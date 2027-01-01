//! Shared cross-platform protocol types for Xiangqi Studio.
//!
//! Used by `xiangqi-core`, `xiangqi-net` (LAN multiplayer), `xiangqi-si` (future 4x3080 GPU SI),
//! and `apps/tauri-app` (Tauri v2 IPC & frontend UI).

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
pub enum SidePreference {
    Red,
    Black,
    Random,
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

/// Time control configuration shared by local Pass-and-Play PvP and LAN matches.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeControl {
    /// Initial time per side in seconds (`0` means unlimited / no clock).
    pub initial_secs: u32,
    /// Increment added after each move in seconds.
    pub increment_secs: u32,
}

impl Default for TimeControl {
    fn default() -> Self {
        Self {
            initial_secs: 600,
            increment_secs: 5,
        }
    }
}

/// Three-outcome Win/Draw/Loss probability normalized from **Red's perspective**
/// (used by future Xiangqi SI analysis & replay telemetry).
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
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EngineKind {
    RemoteSi,
    OpeningBook,
    UcciExternal,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiPvLine {
    pub multipv: u8,
    pub score_cp: Option<i32>,
    pub mate_in: Option<i32>,
    pub wdl: Wdl,
    pub pv: Vec<String>,
    pub pv_chinese: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchInfo {
    pub depth: u32,
    pub seldepth: u32,
    pub nodes: u64,
    pub nps: u64,
    pub time_ms: u64,
    pub score_cp: Option<i32>,
    pub mate_in: Option<i32>,
    pub wdl: Wdl,
    pub best_move: Option<MoveDto>,
    pub pv: Vec<String>,
    pub pv_chinese: Vec<String>,
    pub multipv_lines: Vec<MultiPvLine>,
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

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub fen: String,
    pub history_hashes: Vec<u64>,
    pub depth: u32,
    pub time_ms: u64,
    pub multipv: u8,
    pub use_book: bool,
    pub threads: Option<usize>,
}

// ---------------------------------------------------------------------------
// LAN Multiplayer Protocol (Discovery + Framed TCP Match Session)
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanPeer {
    pub peer_id: String,
    pub name: String,
    pub ip: String,
    pub tcp_port: u16,
    pub last_seen_ms: u64,
    pub in_match: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanInvite {
    pub invite_id: String,
    pub from_peer_id: String,
    pub from_name: String,
    pub from_ip: String,
    pub from_port: u16,
    pub inviter_side: SidePreference,
    pub time_control: TimeControl,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanMatchInfo {
    pub match_id: String,
    pub opponent_name: String,
    pub opponent_ip: String,
    pub my_side: Side,
    pub time_control: TimeControl,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanStateSnapshot {
    pub running: bool,
    pub peer_id: String,
    pub nickname: String,
    pub local_ip: String,
    pub tcp_port: u16,
    pub peers: Vec<LanPeer>,
    pub active_match: Option<LanMatchInfo>,
    pub pending_outgoing_to: Option<String>,
    pub pending_incoming: Option<LanInvite>,
}

/// Real-time events pushed from `xiangqi-net` -> Tauri -> React frontend.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum LanEvent {
    PeersUpdated {
        peers: Vec<LanPeer>,
    },
    InviteReceived {
        invite: LanInvite,
    },
    InviteRejected {
        by_name: String,
        reason: String,
    },
    MatchStarted {
        match_info: LanMatchInfo,
    },
    OpponentMove {
        from_row: u8,
        from_col: u8,
        to_row: u8,
        to_col: u8,
        ply: usize,
        remaining_ms: Option<u64>,
    },
    UndoRequested {
        by_name: String,
    },
    UndoResolved {
        accepted: bool,
    },
    DrawOffered {
        by_name: String,
    },
    DrawResolved {
        accepted: bool,
    },
    OpponentResigned {
        by_name: String,
    },
    RematchRequested {
        by_name: String,
    },
    RematchResolved {
        accepted: bool,
        new_my_side: Option<Side>,
    },
    ChatReceived {
        from_name: String,
        text: String,
        timestamp_ms: u64,
    },
    PeerDisconnected {
        reason: String,
    },
    Error {
        message: String,
    },
}

/// WebSocket protocol for future remote 4x3080 `xiangqi-si` GPU server.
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
