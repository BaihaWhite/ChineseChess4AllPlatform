//! High-speed `u128` Bitboard Xiangqi position state, move generation, legality verification,
//! FEN serialization, and Perft benchmarking.

use crate::bitboard::{sq_col, sq_index, sq_row, tables, Bitboard, CoreMove, NUM_SQUARES};
use crate::zobrist;
use thiserror::Error;
use xiangqi_protocol::{PieceDto, PieceType, Side};

pub const INITIAL_FEN: &str =
    "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

#[derive(Debug, Error)]
pub enum FenError {
    #[error("invalid FEN format: {0}")]
    InvalidFormat(String),
    #[error("invalid piece character '{0}'")]
    InvalidPiece(char),
}

#[derive(Clone, Copy, Debug)]
pub struct UndoInfo {
    pub captured: Option<PieceDto>,
    pub prev_zobrist: u64,
    pub prev_halfmove: u32,
    pub prev_fullmove: u32,
}

#[derive(Clone, Debug)]
pub struct Position {
    /// Piece bitboards indexed by `[side][piece_type]`.
    pub bb: [[Bitboard; 7]; 2],
    /// Occupancy per side.
    pub occ_side: [Bitboard; 2],
    /// Combined occupancy of all pieces.
    pub occ_all: Bitboard,
    /// Incremental 9-bit occupancy per row for O(1) horizontal chariot/cannon lookup.
    pub row_occ: [u16; 10],
    /// Incremental 10-bit occupancy per col for O(1) vertical chariot/cannon lookup.
    pub col_occ: [u16; 9],
    /// Direct mailbox for O(1) capture/UI inspection.
    pub mailbox: [Option<PieceDto>; NUM_SQUARES],
    pub turn: Side,
    pub zobrist: u64,
    pub halfmove_clock: u32,
    pub fullmove_number: u32,
}

impl Default for Position {
    fn default() -> Self {
        Self::initial()
    }
}

impl Position {
    pub fn empty() -> Self {
        Self {
            bb: [[Bitboard::EMPTY; 7]; 2],
            occ_side: [Bitboard::EMPTY; 2],
            occ_all: Bitboard::EMPTY,
            row_occ: [0; 10],
            col_occ: [0; 9],
            mailbox: [None; NUM_SQUARES],
            turn: Side::Red,
            zobrist: 0,
            halfmove_clock: 0,
            fullmove_number: 1,
        }
    }

    pub fn initial() -> Self {
        Self::from_fen(INITIAL_FEN).expect("built-in INITIAL_FEN must be valid")
    }

    #[inline]
    pub fn put_piece(&mut self, sq: usize, piece: PieceDto) {
        debug_assert!(sq < NUM_SQUARES);
        if self.mailbox[sq].is_some() {
            self.remove_piece(sq);
        }
        let s = piece.side.index();
        let p = piece.piece_type.index();
        self.bb[s][p].set(sq);
        self.occ_side[s].set(sq);
        self.occ_all.set(sq);
        self.row_occ[sq_row(sq)] |= 1u16 << sq_col(sq);
        self.col_occ[sq_col(sq)] |= 1u16 << sq_row(sq);
        self.mailbox[sq] = Some(piece);
        self.zobrist ^= zobrist::piece_key(piece.side, piece.piece_type, sq);
    }

    #[inline]
    pub fn remove_piece(&mut self, sq: usize) -> Option<PieceDto> {
        let piece = self.mailbox[sq]?;
        let s = piece.side.index();
        let p = piece.piece_type.index();
        self.bb[s][p].clear(sq);
        self.occ_side[s].clear(sq);
        self.occ_all.clear(sq);
        self.row_occ[sq_row(sq)] &= !(1u16 << sq_col(sq));
        self.col_occ[sq_col(sq)] &= !(1u16 << sq_row(sq));
        self.mailbox[sq] = None;
        self.zobrist ^= zobrist::piece_key(piece.side, piece.piece_type, sq);
        Some(piece)
    }

    #[inline]
    pub fn king_sq(&self, side: Side) -> Option<usize> {
        let bb = self.bb[side.index()][PieceType::King.index()];
        if bb.is_empty() {
            None
        } else {
            Some(bb.0.trailing_zeros() as usize)
        }
    }

    /// Check whether the two kings face each other on the same file with no intervening pieces.
    #[inline]
    pub fn kings_facing(&self) -> bool {
        let (Some(rk), Some(bk)) = (self.king_sq(Side::Red), self.king_sq(Side::Black)) else {
            return false;
        };
        let rc = sq_col(rk);
        let bc = sq_col(bk);
        if rc != bc {
            return false;
        }
        let rr = sq_row(rk);
        let br = sq_row(bk);
        let col_mask = self.col_occ[rc];
        // Check bits strictly between br and rr (note br < rr in standard games)
        let lo = br.min(rr);
        let hi = br.max(rr);
        let between_mask = ((1u16 << hi) - 1) & !((1u16 << (lo + 1)) - 1);
        (col_mask & between_mask) == 0
    }

    /// O(1) bitboard attack probe: returns true if `sq` is attacked by any piece of `attacker_side`.
    pub fn is_square_attacked(&self, sq: usize, attacker_side: Side) -> bool {
        let tbl = tables();
        let a = attacker_side.index();
        let r = sq_row(sq);
        let c = sq_col(sq);
        let r_occ = self.row_occ[r] as usize;
        let c_occ = self.col_occ[c] as usize;

        // 1. Chariot (or opposing King along file — handled explicitly too)
        let enemy_chariots = self.bb[a][PieceType::Chariot.index()];
        let enemy_kings = self.bb[a][PieceType::King.index()];
        let enemy_cannons = self.bb[a][PieceType::Cannon.index()];

        let row_ray = tbl.row_chariot[c][r_occ];
        let mut m = row_ray;
        while m != 0 {
            let tc = m.trailing_zeros() as usize;
            m &= m - 1;
            let tsq = sq_index(r, tc);
            if enemy_chariots.contains(tsq) {
                return true;
            }
        }

        let col_ray = tbl.col_chariot[r][c_occ];
        let mut m = col_ray;
        while m != 0 {
            let tr = m.trailing_zeros() as usize;
            m &= m - 1;
            let tsq = sq_index(tr, c);
            if enemy_chariots.contains(tsq) {
                return true;
            }
        }

        // 2. Cannon (requires exactly one screen)
        if !enemy_cannons.is_empty() {
            let mut m = tbl.row_cannon_cap[c][r_occ];
            while m != 0 {
                let tc = m.trailing_zeros() as usize;
                m &= m - 1;
                if enemy_cannons.contains(sq_index(r, tc)) {
                    return true;
                }
            }
            let mut m = tbl.col_cannon_cap[r][c_occ];
            while m != 0 {
                let tr = m.trailing_zeros() as usize;
                m &= m - 1;
                if enemy_cannons.contains(sq_index(tr, c)) {
                    return true;
                }
            }
        }

        // 3. Horse
        let enemy_horses = self.bb[a][PieceType::Horse.index()];
        if !enemy_horses.is_empty() {
            let (cnt, ref entries) = tbl.horse_attackers[sq];
            for entry in entries.iter().take(cnt as usize) {
                if enemy_horses.contains(entry.target as usize)
                    && !self.occ_all.contains(entry.leg as usize)
                {
                    return true;
                }
            }
        }

        // 4. Pawn
        let defender_side = attacker_side.opponent();
        if !(tbl.pawn_attackers[defender_side.index()][sq]
            & self.bb[a][PieceType::Pawn.index()])
        .is_empty()
        {
            return true;
        }

        // 5. King direct adjacent attack (relevant when probing non-king target squares)
        if !(tbl.king_moves[sq] & enemy_kings).is_empty() {
            return true;
        }

        // 6. Advisor & Elephant (relevant for general square-attack / rootless-chase checks)
        let enemy_advisors = self.bb[a][PieceType::Advisor.index()];
        if !(tbl.advisor_moves[sq] & enemy_advisors).is_empty() {
            return true;
        }

        let enemy_elephants = self.bb[a][PieceType::Elephant.index()];
        if !enemy_elephants.is_empty() {
            let (cnt, ref entries) = tbl.elephant_moves[sq];
            for entry in entries.iter().take(cnt as usize) {
                if enemy_elephants.contains(entry.target as usize)
                    && !self.occ_all.contains(entry.leg as usize)
                {
                    return true;
                }
            }
        }

        false
    }

    #[inline]
    pub fn is_in_check(&self, side: Side) -> bool {
        let Some(ksq) = self.king_sq(side) else {
            return true;
        };
        if self.kings_facing() {
            return true;
        }
        self.is_square_attacked(ksq, side.opponent())
    }

    pub fn make_move(&mut self, mv: CoreMove) -> UndoInfo {
        let from = mv.from as usize;
        let to = mv.to as usize;
        let prev_zobrist = self.zobrist;
        let prev_halfmove = self.halfmove_clock;
        let prev_fullmove = self.fullmove_number;

        let mover = self
            .remove_piece(from)
            .expect("make_move called on empty source square");
        let captured = self.remove_piece(to);
        self.put_piece(to, mover);

        if captured.is_some() {
            self.halfmove_clock = 0;
        } else {
            self.halfmove_clock += 1;
        }

        if self.turn == Side::Black {
            self.fullmove_number += 1;
        }
        self.turn = self.turn.opponent();
        self.zobrist ^= zobrist::keys().side_to_move;

        UndoInfo {
            captured,
            prev_zobrist,
            prev_halfmove,
            prev_fullmove,
        }
    }

    pub fn unmake_move(&mut self, mv: CoreMove, undo: UndoInfo) {
        let from = mv.from as usize;
        let to = mv.to as usize;

        self.turn = self.turn.opponent();
        let mover = self
            .remove_piece(to)
            .expect("unmake_move called on empty target square");
        self.put_piece(from, mover);
        if let Some(cap) = undo.captured {
            self.put_piece(to, cap);
        }

        self.zobrist = undo.prev_zobrist;
        self.halfmove_clock = undo.prev_halfmove;
        self.fullmove_number = undo.prev_fullmove;
    }

    /// Generate all pseudo-legal moves for the side to move into `out`.
    pub fn generate_pseudo_legal_moves(&self, out: &mut Vec<CoreMove>) {
        out.clear();
        let tbl = tables();
        let side = self.turn;
        let s = side.index();
        let own_occ = self.occ_side[s];
        let opp_occ = self.occ_side[side.opponent().index()];

        // Chariots
        let mut chariots = self.bb[s][PieceType::Chariot.index()];
        while let Some(from) = chariots.pop_lsb() {
            let r = sq_row(from);
            let c = sq_col(from);

            let mut row_targets = tbl.row_chariot[c][self.row_occ[r] as usize];
            while row_targets != 0 {
                let tc = row_targets.trailing_zeros() as usize;
                row_targets &= row_targets - 1;
                let to = sq_index(r, tc);
                if !own_occ.contains(to) {
                    out.push(CoreMove::new(from as u8, to as u8));
                }
            }

            let mut col_targets = tbl.col_chariot[r][self.col_occ[c] as usize];
            while col_targets != 0 {
                let tr = col_targets.trailing_zeros() as usize;
                col_targets &= col_targets - 1;
                let to = sq_index(tr, c);
                if !own_occ.contains(to) {
                    out.push(CoreMove::new(from as u8, to as u8));
                }
            }
        }

        // Cannons (quiet along chariot rays minus occupancy; captures over exactly 1 screen)
        let mut cannons = self.bb[s][PieceType::Cannon.index()];
        while let Some(from) = cannons.pop_lsb() {
            let r = sq_row(from);
            let c = sq_col(from);
            let r_occ = self.row_occ[r];
            let c_occ = self.col_occ[c];

            let mut row_quiet = tbl.row_chariot[c][r_occ as usize] & !r_occ;
            while row_quiet != 0 {
                let tc = row_quiet.trailing_zeros() as usize;
                row_quiet &= row_quiet - 1;
                out.push(CoreMove::new(from as u8, sq_index(r, tc) as u8));
            }
            let mut row_cap = tbl.row_cannon_cap[c][r_occ as usize];
            while row_cap != 0 {
                let tc = row_cap.trailing_zeros() as usize;
                row_cap &= row_cap - 1;
                let to = sq_index(r, tc);
                if opp_occ.contains(to) {
                    out.push(CoreMove::new(from as u8, to as u8));
                }
            }

            let mut col_quiet = tbl.col_chariot[r][c_occ as usize] & !c_occ;
            while col_quiet != 0 {
                let tr = col_quiet.trailing_zeros() as usize;
                col_quiet &= col_quiet - 1;
                out.push(CoreMove::new(from as u8, sq_index(tr, c) as u8));
            }
            let mut col_cap = tbl.col_cannon_cap[r][c_occ as usize];
            while col_cap != 0 {
                let tr = col_cap.trailing_zeros() as usize;
                col_cap &= col_cap - 1;
                let to = sq_index(tr, c);
                if opp_occ.contains(to) {
                    out.push(CoreMove::new(from as u8, to as u8));
                }
            }
        }

        // Horses
        let mut horses = self.bb[s][PieceType::Horse.index()];
        while let Some(from) = horses.pop_lsb() {
            let (cnt, ref entries) = tbl.horse_moves[from];
            for entry in entries.iter().take(cnt as usize) {
                let to = entry.target as usize;
                if !self.occ_all.contains(entry.leg as usize) && !own_occ.contains(to) {
                    out.push(CoreMove::new(from as u8, to as u8));
                }
            }
        }

        // Pawns
        let mut pawns = self.bb[s][PieceType::Pawn.index()];
        while let Some(from) = pawns.pop_lsb() {
            let mut targets = tbl.pawn_moves[s][from] & !own_occ;
            while let Some(to) = targets.pop_lsb() {
                out.push(CoreMove::new(from as u8, to as u8));
            }
        }

        // Elephants
        let mut elephants = self.bb[s][PieceType::Elephant.index()];
        while let Some(from) = elephants.pop_lsb() {
            let (cnt, ref entries) = tbl.elephant_moves[from];
            for entry in entries.iter().take(cnt as usize) {
                let to = entry.target as usize;
                if !self.occ_all.contains(entry.leg as usize) && !own_occ.contains(to) {
                    out.push(CoreMove::new(from as u8, to as u8));
                }
            }
        }

        // Advisors
        let mut advisors = self.bb[s][PieceType::Advisor.index()];
        while let Some(from) = advisors.pop_lsb() {
            let mut targets = tbl.advisor_moves[from] & !own_occ;
            while let Some(to) = targets.pop_lsb() {
                out.push(CoreMove::new(from as u8, to as u8));
            }
        }

        // King
        let mut kings = self.bb[s][PieceType::King.index()];
        while let Some(from) = kings.pop_lsb() {
            let mut targets = tbl.king_moves[from] & !own_occ;
            while let Some(to) = targets.pop_lsb() {
                out.push(CoreMove::new(from as u8, to as u8));
            }
        }
    }

    /// Generate all strictly legal moves (verifying king safety and no flying kings).
    pub fn generate_legal_moves(&mut self) -> Vec<CoreMove> {
        let mut pseudo = Vec::with_capacity(64);
        self.generate_pseudo_legal_moves(&mut pseudo);
        let mover_side = self.turn;
        let mut legal = Vec::with_capacity(pseudo.len());
        for mv in pseudo {
            let undo = self.make_move(mv);
            if !self.is_in_check(mover_side) {
                legal.push(mv);
            }
            self.unmake_move(mv, undo);
        }
        legal
    }

    /// Recursive Perft node counter for correctness & speed benchmarking.
    pub fn perft(&mut self, depth: u32) -> u64 {
        if depth == 0 {
            return 1;
        }
        let mut pseudo = Vec::with_capacity(64);
        self.generate_pseudo_legal_moves(&mut pseudo);
        let mover_side = self.turn;
        let mut nodes = 0u64;
        for mv in pseudo {
            let undo = self.make_move(mv);
            if !self.is_in_check(mover_side) {
                nodes += if depth == 1 { 1 } else { self.perft(depth - 1) };
            }
            self.unmake_move(mv, undo);
        }
        nodes
    }

    /// Parse standard Xiangqi FEN (supports both `w`/`r` for Red and `b` for Black).
    pub fn from_fen(fen: &str) -> Result<Self, FenError> {
        let parts: Vec<&str> = fen.split_whitespace().collect();
        if parts.is_empty() {
            return Err(FenError::InvalidFormat("empty FEN".into()));
        }
        let rows: Vec<&str> = parts[0].split('/').collect();
        if rows.len() != 10 {
            return Err(FenError::InvalidFormat(format!(
                "expected 10 ranks, found {}",
                rows.len()
            )));
        }

        let mut pos = Self::empty();
        for (r, rank_str) in rows.iter().enumerate() {
            let mut c = 0usize;
            for ch in rank_str.chars() {
                if let Some(d) = ch.to_digit(10) {
                    c += d as usize;
                } else {
                    if c >= 9 {
                        return Err(FenError::InvalidFormat(format!("rank {} overflow", r)));
                    }
                    let side = if ch.is_ascii_uppercase() {
                        Side::Red
                    } else {
                        Side::Black
                    };
                    let pt = match ch.to_ascii_lowercase() {
                        'k' => PieceType::King,
                        'a' => PieceType::Advisor,
                        'b' | 'e' => PieceType::Elephant,
                        'n' | 'h' => PieceType::Horse,
                        'r' => PieceType::Chariot,
                        'c' => PieceType::Cannon,
                        'p' => PieceType::Pawn,
                        _ => return Err(FenError::InvalidPiece(ch)),
                    };
                    pos.put_piece(sq_index(r, c), PieceDto { piece_type: pt, side });
                    c += 1;
                }
            }
            if c != 9 {
                return Err(FenError::InvalidFormat(format!(
                    "rank {} has {} files instead of 9",
                    r, c
                )));
            }
        }

        if parts.len() >= 2 {
            pos.turn = match parts[1] {
                "w" | "r" | "W" | "R" => Side::Red,
                "b" | "B" => Side::Black,
                other => {
                    return Err(FenError::InvalidFormat(format!(
                        "invalid side to move '{}'",
                        other
                    )))
                }
            };
        }
        if pos.turn == Side::Black {
            pos.zobrist ^= zobrist::keys().side_to_move;
        }
        if parts.len() >= 5 {
            pos.halfmove_clock = parts[4].parse().unwrap_or(0);
        }
        if parts.len() >= 6 {
            pos.fullmove_number = parts[5].parse().unwrap_or(1).max(1);
        }
        Ok(pos)
    }

    pub fn to_fen(&self) -> String {
        let mut s = String::with_capacity(80);
        for r in 0..10 {
            if r > 0 {
                s.push('/');
            }
            let mut empty = 0u8;
            for c in 0..9 {
                if let Some(p) = self.mailbox[sq_index(r, c)] {
                    if empty > 0 {
                        s.push((b'0' + empty) as char);
                        empty = 0;
                    }
                    let ch = match p.piece_type {
                        PieceType::King => 'k',
                        PieceType::Advisor => 'a',
                        PieceType::Elephant => 'b',
                        PieceType::Horse => 'n',
                        PieceType::Chariot => 'r',
                        PieceType::Cannon => 'c',
                        PieceType::Pawn => 'p',
                    };
                    s.push(if p.side == Side::Red {
                        ch.to_ascii_uppercase()
                    } else {
                        ch
                    });
                } else {
                    empty += 1;
                }
            }
            if empty > 0 {
                s.push((b'0' + empty) as char);
            }
        }
        s.push(' ');
        s.push(if self.turn == Side::Red { 'w' } else { 'b' });
        s.push_str(&format!(" - - {} {}", self.halfmove_clock, self.fullmove_number));
        s
    }

    /// Encode board to the legacy 90-byte format used by NNUE/interop.
    pub fn to_90_bytes(&self) -> [u8; 90] {
        let mut out = [0u8; 90];
        for (sq, cell) in self.mailbox.iter().enumerate() {
            if let Some(p) = cell {
                let pt_val: u8 = match p.piece_type {
                    PieceType::King => 1,
                    PieceType::Advisor => 2,
                    PieceType::Elephant => 3,
                    PieceType::Horse => 4,
                    PieceType::Chariot => 5,
                    PieceType::Cannon => 6,
                    PieceType::Pawn => 7,
                };
                let side_bit: u8 = match p.side {
                    Side::Red => 0x40,
                    Side::Black => 0x80,
                };
                out[sq] = pt_val | side_bit;
            }
        }
        out
    }
}
