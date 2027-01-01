//! Chinese Xiangqi algebraic notation (中文纵线记谱法) and piece naming helpers.

use crate::bitboard::{sq_col, sq_index, sq_row, CoreMove};
use crate::position::Position;
use xiangqi_protocol::{MoveDto, PieceType, Side};

const RED_FILES: [char; 9] = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const RED_STEPS: [char; 10] = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const BLACK_FILES: [char; 9] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const BLACK_STEPS: [char; 10] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

pub fn piece_char(pt: PieceType, side: Side) -> char {
    match (side, pt) {
        (Side::Red, PieceType::King) => '帅',
        (Side::Red, PieceType::Advisor) => '仕',
        (Side::Red, PieceType::Elephant) => '相',
        (Side::Red, PieceType::Horse) => '马',
        (Side::Red, PieceType::Chariot) => '车',
        (Side::Red, PieceType::Cannon) => '炮',
        (Side::Red, PieceType::Pawn) => '兵',
        (Side::Black, PieceType::King) => '将',
        (Side::Black, PieceType::Advisor) => '士',
        (Side::Black, PieceType::Elephant) => '象',
        (Side::Black, PieceType::Horse) => '马',
        (Side::Black, PieceType::Chariot) => '车',
        (Side::Black, PieceType::Cannon) => '炮',
        (Side::Black, PieceType::Pawn) => '卒',
    }
}

pub fn move_to_dto(mv: CoreMove) -> MoveDto {
    MoveDto {
        from_row: mv.from_row(),
        from_col: mv.from_col(),
        to_row: mv.to_row(),
        to_col: mv.to_col(),
        iccs: mv.to_iccs(),
    }
}

/// Format a move in standard Chinese algebraic notation (e.g. `炮二平五`, `马八进七`, `前车进二`)
/// given the `Position` **before** the move is played.
pub fn move_to_chinese(pos: &Position, mv: CoreMove) -> String {
    let from = mv.from as usize;
    let to = mv.to as usize;
    let Some(piece) = pos.mailbox[from] else {
        return mv.to_iccs();
    };

    let fr = sq_row(from);
    let fc = sq_col(from);
    let tr = sq_row(to);
    let tc = sq_col(to);

    let side = piece.side;
    let pt = piece.piece_type;
    let glyph = piece_char(pt, side);

    // Check same-file duplicates of same piece type (excluding advisors/elephants which are unambiguous by move direction usually, though handled gracefully)
    let mut same_file_rows: Vec<usize> = Vec::new();
    for r in 0..10 {
        if let Some(p) = pos.mailbox[sq_index(r, fc)] {
            if p.side == side && p.piece_type == pt {
                same_file_rows.push(r);
            }
        }
    }

    // Sort front-to-back relative to the moving side
    if side == Side::Black {
        same_file_rows.sort_by(|a, b| b.cmp(a));
    } else {
        same_file_rows.sort();
    }

    let file_char = |col: usize| -> char {
        match side {
            Side::Red => RED_FILES[col],
            Side::Black => BLACK_FILES[col],
        }
    };

    let step_char = |steps: usize| -> char {
        let idx = steps.min(9);
        match side {
            Side::Red => RED_STEPS[idx],
            Side::Black => BLACK_STEPS[idx],
        }
    };

    let prefix = if same_file_rows.len() == 2
        && !matches!(pt, PieceType::Advisor | PieceType::Elephant)
    {
        let rank_idx = same_file_rows.iter().position(|&r| r == fr).unwrap_or(0);
        let tag = if rank_idx == 0 { '前' } else { '后' };
        format!("{}{}", tag, glyph)
    } else if same_file_rows.len() >= 3 && pt == PieceType::Pawn {
        let rank_idx = same_file_rows.iter().position(|&r| r == fr).unwrap_or(0);
        let tag = match (same_file_rows.len(), rank_idx) {
            (3, 0) => '前',
            (3, 1) => '中',
            (3, 2) => '后',
            (_, 0) => '一',
            (_, 1) => '二',
            (_, 2) => '三',
            (_, 3) => '四',
            _ => '五',
        };
        format!("{}{}", tag, glyph)
    } else {
        format!("{}{}", glyph, file_char(fc))
    };

    let (action, dest) = if fr == tr {
        ('平', file_char(tc))
    } else {
        let advancing = match side {
            Side::Red => tr < fr,
            Side::Black => tr > fr,
        };
        let act = if advancing { '进' } else { '退' };
        let dst = match pt {
            PieceType::Horse | PieceType::Elephant | PieceType::Advisor => file_char(tc),
            _ => step_char(fr.abs_diff(tr)),
        };
        (act, dst)
    };

    format!("{}{}{}", prefix, action, dest)
}

/// Convert a sequence of ICCS PV moves starting from `pos` into Chinese algebraic notation.
pub fn pv_iccs_to_chinese(pos: &Position, pv: &[String]) -> Vec<String> {
    let mut clone = pos.clone();
    let mut out = Vec::with_capacity(pv.len());
    for iccs in pv {
        let Some(mv) = CoreMove::from_iccs(iccs) else {
            break;
        };
        if clone.mailbox[mv.from as usize].is_none() {
            break;
        }
        out.push(move_to_chinese(&clone, mv));
        clone.make_move(mv);
    }
    out
}
