//! Shared cross-platform protocol types for Chinese Chess (Xiangqi).
//!
//! Used by `xiangqi-core`, `xiangqi-nnue`, `xiangqi-si` (4x3080 GPU server),
//! and `apps/tauri-app` (Tauri v2 IPC & WebSocket transport).

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Red,
    Black,
}

impl Side {
    #[inline]
    pub const fn opponent(self) -> Self {
        match self {
            Side::Red => Side::Black,
            Side::Black => Side::Red,
        }
    }

    #[inline]
    pub const fn index(self) -> usize {
        match self {
            Side::Red => 0,
            Side::Black => 1,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PieceType {
    King,
    Advisor,
    Elephant,
    Horse,
    Chariot,
    Cannon,
    Pawn,
}

impl PieceType {
    pub const ALL: [PieceType; 7] = [
        PieceType::King,
        PieceType::Advisor,
        PieceType::Elephant,
        PieceType::Horse,
        PieceType::Chariot,
        PieceType::Cannon,
        PieceType::Pawn,
    ];

    #[inline]
    pub const fn index(self) -> usize {
        match self {
            PieceType::King => 0,
            PieceType::Advisor => 1,
            PieceType::Elephant => 2,
            PieceType::Horse => 3,
            PieceType::Chariot => 4,
            PieceType::Cannon => 5,
            PieceType::Pawn => 6,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PieceDto {
    pub piece_type: PieceType,
    pub side: Side,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveDto {
    pub from_row: u8,
    pub from_col: u8,
    pub to_row: u8,
    pub to_col: u8,
    /// Standard ICCS coordinate notation (e.g. `h2e2`).
    pub iccs: String,
}

/// Three-outcome Win/Draw/Loss probability always normalized from **Red's perspective**
/// (`red_win + draw + black_win ≈ 1.0`), so UI win-rate bars stay visually stable across plies.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wdl {
    pub red_win: f32,
    pub draw: f32,
    pub black_win: f32,
}

impl Wdl {
    pub const EVEN: Self = Self {
        red_win: 0.35,
        draw: 0.30,
        black_win: 0.35,
    };

    /// Convert a centipawn score (from `side_to_move` perspective) into a calibrated WDL triplet
    /// from Red's perspective.
    pub fn from_cp_for_side(cp: i32, side_to_move: Side) -> Self {
        let red_cp = match side_to_move {
            Side::Red => cp as f32,
            Side::Black => -(cp as f32),
        };
        // Smooth logistic mapping tuned for Xiangqi draw rates.
        let win_prob = 1.0 / (1.0 + (-red_cp / 260.0).exp());
        let decisiveness = (red_cp.abs() / 420.0).tanh();
        let draw = (0.36 * (1.0 - decisiveness)).clamp(0.02, 0.45);
        let remaining = 1.0 - draw;
        let red_win = (remaining * win_prob).clamp(0.0, 1.0);
        let black_win = (remaining * (1.0 - win_prob)).clamp(0.0, 1.0);
        Self {
            red_win,
            draw,
            black_win,
        }
    }

    pub fn from_mate_for_side(mate_in: i32, side_to_move: Side) -> Self {
        let red_winning = match side_to_move {
            Side::Red => mate_in > 0,
            Side::Black => mate_in < 0,
        };
        if red_winning {
            Self {
                red_win: 0.995,
                draw: 0.004,
                black_win: 0.001,
            }
        } else {
            Self {
                red_win: 0.001,
                draw: 0.004,
                black_win: 0.995,
            }
        }
    }

    /// Red expected score in `[0.0, 1.0]` (`red_win + 0.5 * draw`).
    pub fn red_expectation(&self) -> f32 {
        (self.red_win + 0.5 * self.draw).clamp(0.0, 1.0)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EngineKind {
    LocalNnue,
    RemoteSi,
    OpeningBook,
    UcciExternal,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiPvLine {
    pub multipv: u8,
    /// Score in centipawns from **Red's perspective** (positive favors Red).
    pub score_cp: Option<i32>,
    /// Positive = Red mates in N plies, Negative = Black mates in N plies.
    pub mate_in: Option<i32>,
    pub wdl: Wdl,
    /// Principal variation in ICCS notation.
    pub pv: Vec<String>,
    /// Principal variation in standard Chinese algebraic notation (e.g. `炮二平五`).
    pub pv_chinese: Vec<String>,
}

/// Real-time or final engine search telemetry streamed to frontends.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchInfo {
    pub depth: u32,
    pub seldepth: u32,
    pub nodes: u64,
    pub nps: u64,
    pub time_ms: u64,
    /// Score in centipawns from **Red's perspective**.
    pub score_cp: Option<i32>,
    /// Positive = Red mates in N plies, Negative = Black mates in N plies.
    pub mate_in: Option<i32>,
    pub wdl: Wdl,
    /// Best move in ICCS if available.
    pub best_move: Option<MoveDto>,
    /// Principal variation in ICCS notation.
    pub pv: Vec<String>,
    /// Principal variation in Chinese notation.
    pub pv_chinese: Vec<String>,
    /// Multi-PV candidate lines.
    pub multipv_lines: Vec<MultiPvLine>,
    /// Whether an endgame tablebase (EGTB) probe resolved the node.
    pub egtb_hit: bool,
    pub engine_kind: EngineKind,
    pub model_name: Option<String>,
    pub is_final: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum GameStatus {
    Ongoing,
    RedWin { reason: String },
    BlackWin { reason: String },
    Draw { reason: String },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveHistoryEntry {
    pub ply: usize,
    pub side: Side,
    pub mv: MoveDto,
    pub chinese: String,
    pub captured: Option<PieceDto>,
    pub fen_after: String,
    pub wdl: Option<Wdl>,
    pub score_cp: Option<i32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardSnapshot {
    /// 10 rows x 9 cols (`row 0` is Black back rank, `row 9` is Red back rank).
    pub board: Vec<Vec<Option<PieceDto>>>,
    pub fen: String,
    pub turn: Side,
    pub status: GameStatus,
    pub in_check: bool,
    pub last_move: Option<MoveDto>,
    pub legal_moves: Vec<MoveDto>,
    pub history: Vec<MoveHistoryEntry>,
    pub halfmove_clock: u32,
    pub fullmove_number: u32,
    pub can_undo: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DifficultyPreset {
    Beginner,
    Intermediate,
    Advanced,
    Master,
    Grandmaster,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub fen: String,
    pub history_hashes: Vec<u64>,
    pub depth: u32,
    pub time_ms: u64,
    pub multipv: u8,
    pub use_book: bool,
    pub random_move_chance: f32,
    pub book_random_chance: f32,
    pub threads: Option<usize>,
}

/// WebSocket protocol between Tauri/Web frontends and a remote `xiangqi-si` 4x3080 GPU server.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum RemoteSiMessage {
    Ping,
    Pong {
        server_version: String,
        model_name: String,
        gpu_devices: Vec<String>,
    },
    Analyze {
        request_id: String,
        request: SearchRequest,
    },
    Stop {
        request_id: String,
    },
    SearchUpdate {
        request_id: String,
        info: SearchInfo,
    },
    Error {
        request_id: Option<String>,
        message: String,
    },
}
