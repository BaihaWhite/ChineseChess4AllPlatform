//! Path-dependent Xiangqi rule referee (perpetual check, rootless chase, repetition, 60-move rule)
//! and stateful `GameSession` used by desktop/mobile UIs and self-play harnesses.

use crate::bitboard::{Bitboard, CoreMove};
use crate::notation::{move_to_chinese, move_to_dto};
use crate::position::{Position, UndoInfo};
use xiangqi_protocol::{BoardSnapshot, GameStatus, MoveDto, MoveHistoryEntry, PieceDto, PieceType, Side, Wdl};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RepetitionVerdict {
    None,
    /// Side to blame perpetually checked -> loses.
    PerpetualCheckLoss(Side),
    /// Side to blame perpetually chased an undefended non-pawn piece -> loses.
    PerpetualChaseLoss(Side),
    /// Both sides repeated idly or mutually -> draw.
    MutualRepetitionDraw,
}

#[derive(Clone, Debug)]
struct IrreversiblePly {
    zobrist_after: u64,
    mover: Side,
    gave_check: bool,
    /// Bitmask of opponent undefended pieces newly threatened after this move.
    chased_mask: Bitboard,
}

#[derive(Clone, Debug)]
struct AppliedMove {
    mv: CoreMove,
    undo: UndoInfo,
    entry: MoveHistoryEntry,
    irreversible_snapshot: Option<(u64, Vec<IrreversiblePly>)>,
}

/// Inspect undefended valuable opponent pieces (excluding Kings and uncrossed Pawns) currently
/// attacked by `attacker_side` in `pos`. Used by Phase-1 rootless chase detection.
pub fn find_undefended_attacked_targets(pos: &Position, attacker_side: Side) -> Bitboard {
    let defender = attacker_side.opponent();
    let d = defender.index();
    let mut targets = Bitboard::EMPTY;

    for pt in [
        PieceType::Chariot,
        PieceType::Cannon,
        PieceType::Horse,
        PieceType::Elephant,
        PieceType::Advisor,
    ] {
        let mut bb = pos.bb[d][pt.index()];
        while let Some(sq) = bb.pop_lsb() {
            if pos.is_square_attacked(sq, attacker_side) && !pos.is_square_attacked(sq, defender) {
                targets.set(sq);
            }
        }
    }
    targets
}

/// Evaluate a repetition loop over the irreversible history slice `[loop_start..]`.
fn judge_repetition_cycle(cycle: &[IrreversiblePly]) -> RepetitionVerdict {
    if cycle.len() < 4 {
        return RepetitionVerdict::None;
    }

    let mut red_all_checks = true;
    let mut black_all_checks = true;
    let mut red_has_moves = false;
    let mut black_has_moves = false;
    let mut red_chase_common = Bitboard(!0u128);
    let mut black_chase_common = Bitboard(!0u128);

    for ply in cycle {
        match ply.mover {
            Side::Red => {
                red_has_moves = true;
                if !ply.gave_check {
                    red_all_checks = false;
                }
                red_chase_common &= ply.chased_mask;
            }
            Side::Black => {
                black_has_moves = true;
                if !ply.gave_check {
                    black_all_checks = false;
                }
                black_chase_common &= ply.chased_mask;
            }
        }
    }

    let red_perp_check = red_has_moves && red_all_checks;
    let black_perp_check = black_has_moves && black_all_checks;
    match (red_perp_check, black_perp_check) {
        (true, false) => return RepetitionVerdict::PerpetualCheckLoss(Side::Red),
        (false, true) => return RepetitionVerdict::PerpetualCheckLoss(Side::Black),
        (true, true) => return RepetitionVerdict::MutualRepetitionDraw,
        (false, false) => {}
    }

    let red_perp_chase = red_has_moves && !red_chase_common.is_empty();
    let black_perp_chase = black_has_moves && !black_chase_common.is_empty();
    match (red_perp_chase, black_perp_chase) {
        (true, false) => RepetitionVerdict::PerpetualChaseLoss(Side::Red),
        (false, true) => RepetitionVerdict::PerpetualChaseLoss(Side::Black),
        _ => RepetitionVerdict::MutualRepetitionDraw,
    }
}

/// High-level game session managing position, move history, undo stack, repetition adjudication,
/// and UI snapshots.
#[derive(Clone, Debug)]
pub struct GameSession {
    pub position: Position,
    initial_fen: String,
    base_zobrist: u64,
    applied: Vec<AppliedMove>,
    irreversible: Vec<IrreversiblePly>,
    pub status: GameStatus,
}

impl Default for GameSession {
    fn default() -> Self {
        Self::new()
    }
}

impl GameSession {
    pub fn new() -> Self {
        Self::from_position(Position::initial())
    }

    pub fn from_fen(fen: &str) -> Result<Self, crate::position::FenError> {
        let pos = Position::from_fen(fen)?;
        Ok(Self::from_position(pos))
    }

    pub fn from_position(position: Position) -> Self {
        let initial_fen = position.to_fen();
        let base_zobrist = position.zobrist;
        let mut session = Self {
            position,
            initial_fen,
            base_zobrist,
            applied: Vec::new(),
            irreversible: Vec::new(),
            status: GameStatus::Ongoing,
        };
        session.refresh_terminal_status();
        session
    }

    pub fn reset(&mut self) {
        *self = Self::new();
    }

    pub fn initial_fen(&self) -> &str {
        &self.initial_fen
    }

    pub fn zobrist_history(&self) -> Vec<u64> {
        let mut out = Vec::with_capacity(self.irreversible.len() + 1);
        out.push(self.base_zobrist);
        for p in &self.irreversible {
            out.push(p.zobrist_after);
        }
        out
    }

    /// Generate strictly legal moves, filtering out moves that would immediately trigger a
    /// forbidden perpetual-check or rootless perpetual-chase loss for the moving side.
    pub fn legal_moves(&mut self) -> Vec<CoreMove> {
        if self.status != GameStatus::Ongoing {
            return Vec::new();
        }
        let raw = self.position.generate_legal_moves();
        let mover = self.position.turn;

        let mut filtered = Vec::with_capacity(raw.len());
        for mv in raw {
            if !self.would_trigger_forbidden_repetition(mv, mover) {
                filtered.push(mv);
            }
        }
        // If every legal move violates repetition, fall back to raw moves (game ends on play).
        if filtered.is_empty() {
            self.position.generate_legal_moves()
        } else {
            filtered
        }
    }

    fn would_trigger_forbidden_repetition(&mut self, mv: CoreMove, mover: Side) -> bool {
        let undo = self.position.make_move(mv);
        let forbidden = if undo.captured.is_some() {
            false
        } else {
            let z = self.position.zobrist;
            let gave_check = self.position.is_in_check(mover.opponent());
            let chased_mask = find_undefended_attacked_targets(&self.position, mover);
            let mut occurrences = usize::from(self.base_zobrist == z);
            let mut last_idx = None;
            for (idx, ply) in self.irreversible.iter().enumerate() {
                if ply.zobrist_after == z {
                    occurrences += 1;
                    last_idx = Some(idx);
                }
            }
            if occurrences >= 2 {
                let start = last_idx.map(|i| i + 1).unwrap_or(0);
                let mut cycle: Vec<IrreversiblePly> = self.irreversible[start..].to_vec();
                cycle.push(IrreversiblePly {
                    zobrist_after: z,
                    mover,
                    gave_check,
                    chased_mask,
                });
                matches!(
                    judge_repetition_cycle(&cycle),
                    RepetitionVerdict::PerpetualCheckLoss(s) | RepetitionVerdict::PerpetualChaseLoss(s) if s == mover
                )
            } else {
                false
            }
        };
        self.position.unmake_move(mv, undo);
        forbidden
    }

    /// Apply a move if legal, recording notation, history, and adjudicating game status.
    pub fn play_move(&mut self, mv: CoreMove, wdl: Option<Wdl>, score_cp: Option<i32>) -> Result<(), String> {
        if self.status != GameStatus::Ongoing {
            return Err("对局已结束".into());
        }
        let legal = self.position.generate_legal_moves();
        if !legal.contains(&mv) {
            return Err(format!("非法着法: {}", mv.to_iccs()));
        }

        let mover = self.position.turn;
        let chinese = move_to_chinese(&self.position, mv);
        let undo = self.position.make_move(mv);
        let fen_after = self.position.to_fen();

        let gave_check = self.position.is_in_check(mover.opponent());
        let chased_mask = find_undefended_attacked_targets(&self.position, mover);

        let irreversible_snapshot = if undo.captured.is_some() {
            let prev_base = self.base_zobrist;
            let prev_irrev = std::mem::take(&mut self.irreversible);
            self.base_zobrist = self.position.zobrist;
            Some((prev_base, prev_irrev))
        } else {
            self.irreversible.push(IrreversiblePly {
                zobrist_after: self.position.zobrist,
                mover,
                gave_check,
                chased_mask,
            });
            None
        };

        let entry = MoveHistoryEntry {
            ply: self.applied.len() + 1,
            side: mover,
            mv: move_to_dto(mv),
            chinese,
            captured: undo.captured,
            fen_after,
            wdl,
            score_cp,
        };

        self.applied.push(AppliedMove {
            mv,
            undo,
            entry,
            irreversible_snapshot,
        });

        self.refresh_terminal_status();
        Ok(())
    }

    /// Undo `plies` half-moves (e.g. `1` for PvP, `2` for PvAI).
    pub fn undo(&mut self, plies: usize) -> usize {
        let mut undone = 0;
        for _ in 0..plies {
            let Some(last) = self.applied.pop() else {
                break;
            };
            self.position.unmake_move(last.mv, last.undo);
            if let Some((prev_base, prev_irrev)) = last.irreversible_snapshot {
                self.base_zobrist = prev_base;
                self.irreversible = prev_irrev;
            } else {
                self.irreversible.pop();
            }
            undone += 1;
        }
        self.status = GameStatus::Ongoing;
        self.refresh_terminal_status();
        undone
    }

    fn refresh_terminal_status(&mut self) {
        // 1. Check repetition verdict (3rd total occurrence including post-capture/initial base)
        let current_z = self.position.zobrist;
        let matches: Vec<usize> = self
            .irreversible
            .iter()
            .enumerate()
            .filter_map(|(i, p)| (p.zobrist_after == current_z).then_some(i))
            .collect();
        let total_occurrences = matches.len() + usize::from(current_z == self.base_zobrist);
        if total_occurrences >= 3 {
            let start = if matches.len() >= 2 {
                matches[matches.len() - 2] + 1
            } else {
                0
            };
            let verdict = judge_repetition_cycle(&self.irreversible[start..]);
            match verdict {
                RepetitionVerdict::PerpetualCheckLoss(Side::Red) => {
                    self.status = GameStatus::BlackWin {
                        reason: "红方长将判负".into(),
                    };
                    return;
                }
                RepetitionVerdict::PerpetualCheckLoss(Side::Black) => {
                    self.status = GameStatus::RedWin {
                        reason: "黑方长将判负".into(),
                    };
                    return;
                }
                RepetitionVerdict::PerpetualChaseLoss(Side::Red) => {
                    self.status = GameStatus::BlackWin {
                        reason: "红方长捉判负".into(),
                    };
                    return;
                }
                RepetitionVerdict::PerpetualChaseLoss(Side::Black) => {
                    self.status = GameStatus::RedWin {
                        reason: "黑方长捉判负".into(),
                    };
                    return;
                }
                RepetitionVerdict::MutualRepetitionDraw => {
                    self.status = GameStatus::Draw {
                        reason: "双方不变作和".into(),
                    };
                    return;
                }
                RepetitionVerdict::None => {}
            }
        }

        // 2. 60-move natural rule (120 half-moves without capture)
        if self.position.halfmove_clock >= 120 {
            self.status = GameStatus::Draw {
                reason: "六十回合自然限着作和".into(),
            };
            return;
        }

        // 3. Checkmate / Stalemate (in Xiangqi, having no legal move is always a loss)
        let legal = self.position.generate_legal_moves();
        if legal.is_empty() {
            let in_check = self.position.is_in_check(self.position.turn);
            let reason = if in_check { "绝杀" } else { "困毙" };
            self.status = match self.position.turn {
                Side::Red => GameStatus::BlackWin {
                    reason: format!("红方{}", reason),
                },
                Side::Black => GameStatus::RedWin {
                    reason: format!("黑方{}", reason),
                },
            };
            return;
        }

        self.status = GameStatus::Ongoing;
    }

    pub fn last_move(&self) -> Option<MoveDto> {
        self.applied.last().map(|a| a.entry.mv.clone())
    }

    pub fn history(&self) -> Vec<MoveHistoryEntry> {
        self.applied.iter().map(|a| a.entry.clone()).collect()
    }

    pub fn resign(&mut self, side: Side, custom_reason: Option<String>) {
        if self.status != GameStatus::Ongoing {
            return;
        }
        let reason = custom_reason.unwrap_or_else(|| match side {
            Side::Red => "红方认输".into(),
            Side::Black => "黑方认输".into(),
        });
        self.status = match side {
            Side::Red => GameStatus::BlackWin { reason },
            Side::Black => GameStatus::RedWin { reason },
        };
    }

    pub fn agree_draw(&mut self, custom_reason: Option<String>) {
        if self.status != GameStatus::Ongoing {
            return;
        }
        self.status = GameStatus::Draw {
            reason: custom_reason.unwrap_or_else(|| "双方协议和棋".into()),
        };
    }

    pub fn timeout_loss(&mut self, side: Side) {
        if self.status != GameStatus::Ongoing {
            return;
        }
        self.status = match side {
            Side::Red => GameStatus::BlackWin {
                reason: "红方超时判负".into(),
            },
            Side::Black => GameStatus::RedWin {
                reason: "黑方超时判负".into(),
            },
        };
    }

    /// Export move history in clean Chinese Xiangqi PGN text format.
    pub fn to_pgn(&self, red_name: &str, black_name: &str, event: &str) -> String {
        let result_tag = match &self.status {
            GameStatus::RedWin { .. } => "1-0",
            GameStatus::BlackWin { .. } => "0-1",
            GameStatus::Draw { .. } => "1/2-1/2",
            GameStatus::Ongoing => "*",
        };
        let mut out = String::new();
        out.push_str(&format!("[Game \"Chinese Chess\"]\n"));
        out.push_str(&format!("[Event \"{}\"]\n", event));
        out.push_str(&format!("[Red \"{}\"]\n", red_name));
        out.push_str(&format!("[Black \"{}\"]\n", black_name));
        if self.initial_fen != crate::position::INITIAL_FEN {
            out.push_str(&format!("[FEN \"{}\"]\n", self.initial_fen));
        }
        out.push_str(&format!("[Result \"{}\"]\n\n", result_tag));

        for (idx, item) in self.applied.iter().enumerate() {
            if idx % 2 == 0 {
                out.push_str(&format!("{}. {} ", idx / 2 + 1, item.entry.chinese));
            } else {
                out.push_str(&format!("{}\n", item.entry.chinese));
            }
        }
        if self.applied.len() % 2 == 1 {
            out.push('\n');
        }
        out.push_str(result_tag);
        out.push('\n');
        out
    }

    pub fn to_snapshot(&mut self) -> BoardSnapshot {
        let mut board: Vec<Vec<Option<PieceDto>>> = Vec::with_capacity(10);
        for r in 0..10 {
            let mut row = Vec::with_capacity(9);
            for c in 0..9 {
                row.push(self.position.mailbox[r * 9 + c]);
            }
            board.push(row);
        }
        let legal_moves = self.legal_moves().into_iter().map(move_to_dto).collect();
        BoardSnapshot {
            board,
            fen: self.position.to_fen(),
            turn: self.position.turn,
            status: self.status.clone(),
            in_check: self.position.is_in_check(self.position.turn),
            last_move: self.last_move(),
            legal_moves,
            history: self.history(),
            halfmove_clock: self.position.halfmove_clock,
            fullmove_number: self.position.fullmove_number,
            can_undo: !self.applied.is_empty(),
        }
    }
}
