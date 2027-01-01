//! Single-integer `u128` bitboard representation and L1-resident row/col sliding lookup tables
//! for 9x10 Chinese Chess (Xiangqi).
//!
//! Square layout: `sq = row * 9 + col` where `row ∈ 0..10` (0 = Black back rank, 9 = Red back rank)
//! and `col ∈ 0..9` (0 = left file, 8 = right file).

use std::ops::{BitAnd, BitAndAssign, BitOr, BitOrAssign, BitXor, BitXorAssign, Not};
use std::sync::OnceLock;
use xiangqi_protocol::Side;

pub const BOARD_ROWS: usize = 10;
pub const BOARD_COLS: usize = 9;
pub const NUM_SQUARES: usize = 90;
pub const BOARD_MASK: u128 = (1u128 << NUM_SQUARES) - 1;

#[inline]
pub const fn sq_index(row: usize, col: usize) -> usize {
    row * BOARD_COLS + col
}

#[inline]
pub const fn sq_row(sq: usize) -> usize {
    sq / BOARD_COLS
}

#[inline]
pub const fn sq_col(sq: usize) -> usize {
    sq % BOARD_COLS
}

/// Compact 16-bit move encoding: `from_sq (7 bits) | to_sq (7 bits)`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct CoreMove {
    pub from: u8,
    pub to: u8,
}

impl CoreMove {
    #[inline]
    pub const fn new(from: u8, to: u8) -> Self {
        Self { from, to }
    }

    #[inline]
    pub const fn from_coords(from_row: u8, from_col: u8, to_row: u8, to_col: u8) -> Self {
        Self {
            from: from_row * 9 + from_col,
            to: to_row * 9 + to_col,
        }
    }

    #[inline]
    pub const fn from_row(self) -> u8 {
        self.from / 9
    }

    #[inline]
    pub const fn from_col(self) -> u8 {
        self.from % 9
    }

    #[inline]
    pub const fn to_row(self) -> u8 {
        self.to / 9
    }

    #[inline]
    pub const fn to_col(self) -> u8 {
        self.to % 9
    }

    /// Standard ICCS coordinate notation (`a0` = bottom-left `(9,0)`, `i9` = top-right `(0,8)`).
    pub fn to_iccs(self) -> String {
        let fc = (b'a' + self.from_col()) as char;
        let fr = (b'0' + (9 - self.from_row())) as char;
        let tc = (b'a' + self.to_col()) as char;
        let tr = (b'0' + (9 - self.to_row())) as char;
        let mut s = String::with_capacity(4);
        s.push(fc);
        s.push(fr);
        s.push(tc);
        s.push(tr);
        s
    }

    pub fn from_iccs(s: &str) -> Option<Self> {
        let b = s.as_bytes();
        if b.len() != 4 {
            return None;
        }
        if !(b'a'..=b'i').contains(&b[0])
            || !(b'0'..=b'9').contains(&b[1])
            || !(b'a'..=b'i').contains(&b[2])
            || !(b'0'..=b'9').contains(&b[3])
        {
            return None;
        }
        let fc = b[0] - b'a';
        let fr = 9 - (b[1] - b'0');
        let tc = b[2] - b'a';
        let tr = 9 - (b[3] - b'0');
        Some(Self::from_coords(fr, fc, tr, tc))
    }
}

/// 90-bit bitboard packed into a single native `u128`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Bitboard(pub u128);

impl Bitboard {
    pub const EMPTY: Self = Self(0);

    #[inline]
    pub const fn from_sq(sq: usize) -> Self {
        Self(1u128 << sq)
    }

    #[inline]
    pub const fn is_empty(self) -> bool {
        self.0 == 0
    }

    #[inline]
    pub const fn count(self) -> u32 {
        self.0.count_ones()
    }

    #[inline]
    pub const fn contains(self, sq: usize) -> bool {
        ((self.0 >> sq) & 1) != 0
    }

    #[inline]
    pub fn set(&mut self, sq: usize) {
        self.0 |= 1u128 << sq;
    }

    #[inline]
    pub fn clear(&mut self, sq: usize) {
        self.0 &= !(1u128 << sq);
    }

    #[inline]
    pub fn pop_lsb(&mut self) -> Option<usize> {
        if self.0 == 0 {
            None
        } else {
            let sq = self.0.trailing_zeros() as usize;
            self.0 &= self.0 - 1;
            Some(sq)
        }
    }
}

impl BitOr for Bitboard {
    type Output = Self;
    #[inline]
    fn bitor(self, rhs: Self) -> Self {
        Self(self.0 | rhs.0)
    }
}
impl BitOrAssign for Bitboard {
    #[inline]
    fn bitor_assign(&mut self, rhs: Self) {
        self.0 |= rhs.0;
    }
}
impl BitAnd for Bitboard {
    type Output = Self;
    #[inline]
    fn bitand(self, rhs: Self) -> Self {
        Self(self.0 & rhs.0)
    }
}
impl BitAndAssign for Bitboard {
    #[inline]
    fn bitand_assign(&mut self, rhs: Self) {
        self.0 &= rhs.0;
    }
}
impl BitXor for Bitboard {
    type Output = Self;
    #[inline]
    fn bitxor(self, rhs: Self) -> Self {
        Self(self.0 ^ rhs.0)
    }
}
impl BitXorAssign for Bitboard {
    #[inline]
    fn bitxor_assign(&mut self, rhs: Self) {
        self.0 ^= rhs.0;
    }
}
impl Not for Bitboard {
    type Output = Self;
    #[inline]
    fn not(self) -> Self {
        Self((!self.0) & BOARD_MASK)
    }
}

#[derive(Clone, Copy, Debug)]
pub struct LegMove {
    pub leg: u8,
    pub target: u8,
}

/// Compact precomputed attack tables designed to fit inside L1/L2 cache on both x86-64 and ARM64.
pub struct AttackTables {
    /// Row chariot reach mask (9-bit): `[col 0..9][row_occ 0..512]`
    pub row_chariot: [[u16; 512]; 9],
    /// Row cannon capture mask (9-bit, jumps exactly 1 screen): `[col 0..9][row_occ 0..512]`
    pub row_cannon_cap: [[u16; 512]; 9],
    /// Col chariot reach mask (10-bit): `[row 0..10][col_occ 0..1024]`
    pub col_chariot: [[u16; 1024]; 10],
    /// Col cannon capture mask (10-bit, jumps exactly 1 screen): `[row 0..10][col_occ 0..1024]`
    pub col_cannon_cap: [[u16; 1024]; 10],
    /// King legal palace moves from each square.
    pub king_moves: [Bitboard; NUM_SQUARES],
    /// Advisor legal palace moves from each square.
    pub advisor_moves: [Bitboard; NUM_SQUARES],
    /// Pawn legal moves per `[side][sq]`.
    pub pawn_moves: [[Bitboard; NUM_SQUARES]; 2],
    /// Reverse pawn attackers (squares from which an enemy pawn attacks `sq`) per `[defender_side][sq]`.
    pub pawn_attackers: [[Bitboard; NUM_SQUARES]; 2],
    /// Horse moves with leg square per `[sq]`: `(count, [LegMove; 8])`.
    pub horse_moves: [(u8, [LegMove; 8]); NUM_SQUARES],
    /// Reverse horse attackers to `sq`: `(leg_sq, attacker_horse_sq)`.
    pub horse_attackers: [(u8, [LegMove; 8]); NUM_SQUARES],
    /// Elephant moves with eye square per `[sq]` (already constrained to own half).
    pub elephant_moves: [(u8, [LegMove; 4]); NUM_SQUARES],
}

static TABLES: OnceLock<AttackTables> = OnceLock::new();

#[inline]
pub fn tables() -> &'static AttackTables {
    TABLES.get_or_init(build_tables)
}

#[inline]
pub const fn in_palace(row: i32, col: i32, side: Side) -> bool {
    if col < 3 || col > 5 {
        return false;
    }
    match side {
        Side::Red => row >= 7 && row <= 9,
        Side::Black => row >= 0 && row <= 2,
    }
}

fn line_attacks(pos: usize, len: usize, occ: usize) -> (u16, u16) {
    let mut chariot = 0u16;
    let mut cannon_cap = 0u16;

    // Scan left/up (decreasing index)
    let mut seen_screen = false;
    let mut i = pos;
    while i > 0 {
        i -= 1;
        let bit = 1u16 << i;
        let occupied = (occ & (1 << i)) != 0;
        if !seen_screen {
            chariot |= bit;
            if occupied {
                seen_screen = true;
            }
        } else if occupied {
            cannon_cap |= bit;
            break;
        }
    }

    // Scan right/down (increasing index)
    seen_screen = false;
    let mut j = pos + 1;
    while j < len {
        let bit = 1u16 << j;
        let occupied = (occ & (1 << j)) != 0;
        if !seen_screen {
            chariot |= bit;
            if occupied {
                seen_screen = true;
            }
        } else if occupied {
            cannon_cap |= bit;
            break;
        }
        j += 1;
    }

    (chariot, cannon_cap)
}

fn build_tables() -> AttackTables {
    let mut row_chariot = [[0u16; 512]; 9];
    let mut row_cannon_cap = [[0u16; 512]; 9];
    for c in 0..9 {
        for occ in 0..512 {
            let (ch, ca) = line_attacks(c, 9, occ);
            row_chariot[c][occ] = ch;
            row_cannon_cap[c][occ] = ca;
        }
    }

    let mut col_chariot = [[0u16; 1024]; 10];
    let mut col_cannon_cap = [[0u16; 1024]; 10];
    for r in 0..10 {
        for occ in 0..1024 {
            let (ch, ca) = line_attacks(r, 10, occ);
            col_chariot[r][occ] = ch;
            col_cannon_cap[r][occ] = ca;
        }
    }

    let mut king_moves = [Bitboard::EMPTY; NUM_SQUARES];
    let mut advisor_moves = [Bitboard::EMPTY; NUM_SQUARES];
    let mut pawn_moves = [[Bitboard::EMPTY; NUM_SQUARES]; 2];
    let mut pawn_attackers = [[Bitboard::EMPTY; NUM_SQUARES]; 2];

    let dummy_leg = LegMove { leg: 0, target: 0 };
    let mut horse_moves = [(0u8, [dummy_leg; 8]); NUM_SQUARES];
    let mut horse_attackers = [(0u8, [dummy_leg; 8]); NUM_SQUARES];
    let mut elephant_moves = [(0u8, [dummy_leg; 4]); NUM_SQUARES];

    for r in 0..10i32 {
        for c in 0..9i32 {
            let sq = sq_index(r as usize, c as usize);

            // King & Advisor (valid in either palace)
            for side in [Side::Red, Side::Black] {
                if in_palace(r, c, side) {
                    for (dr, dc) in [(-1, 0), (1, 0), (0, -1), (0, 1)] {
                        let nr = r + dr;
                        let nc = c + dc;
                        if in_palace(nr, nc, side) {
                            king_moves[sq].set(sq_index(nr as usize, nc as usize));
                        }
                    }
                    for (dr, dc) in [(-1, -1), (-1, 1), (1, -1), (1, 1)] {
                        let nr = r + dr;
                        let nc = c + dc;
                        if in_palace(nr, nc, side) {
                            advisor_moves[sq].set(sq_index(nr as usize, nc as usize));
                        }
                    }
                }
            }

            // Red pawn moves upward (r - 1); crosses river when r <= 4
            if r > 0 {
                pawn_moves[Side::Red.index()][sq].set(sq_index((r - 1) as usize, c as usize));
            }
            if r <= 4 {
                if c > 0 {
                    pawn_moves[Side::Red.index()][sq].set(sq_index(r as usize, (c - 1) as usize));
                }
                if c < 8 {
                    pawn_moves[Side::Red.index()][sq].set(sq_index(r as usize, (c + 1) as usize));
                }
            }

            // Black pawn moves downward (r + 1); crosses river when r >= 5
            if r < 9 {
                pawn_moves[Side::Black.index()][sq].set(sq_index((r + 1) as usize, c as usize));
            }
            if r >= 5 {
                if c > 0 {
                    pawn_moves[Side::Black.index()][sq].set(sq_index(r as usize, (c - 1) as usize));
                }
                if c < 8 {
                    pawn_moves[Side::Black.index()][sq].set(sq_index(r as usize, (c + 1) as usize));
                }
            }

            // Horse moves & reverse horse attackers
            let horse_deltas = [
                (-2, -1, -1, 0),
                (-2, 1, -1, 0),
                (2, -1, 1, 0),
                (2, 1, 1, 0),
                (-1, -2, 0, -1),
                (1, -2, 0, -1),
                (-1, 2, 0, 1),
                (1, 2, 0, 1),
            ];
            let mut hm_cnt = 0usize;
            for (dr, dc, lr, lc) in horse_deltas {
                let nr = r + dr;
                let nc = c + dc;
                if (0..10).contains(&nr) && (0..9).contains(&nc) {
                    horse_moves[sq].1[hm_cnt] = LegMove {
                        leg: sq_index((r + lr) as usize, (c + lc) as usize) as u8,
                        target: sq_index(nr as usize, nc as usize) as u8,
                    };
                    hm_cnt += 1;
                }
            }
            horse_moves[sq].0 = hm_cnt as u8;

            // Reverse horse attackers: if a horse at (r+dr, c+dc) jumps to (r, c), its leg is at (r+dr_leg, c+dc_leg)
            let rev_horse = [
                (-2, -1, -1, -1),
                (-2, 1, -1, 1),
                (2, -1, 1, -1),
                (2, 1, 1, 1),
                (-1, -2, -1, -1),
                (1, -2, 1, -1),
                (-1, 2, -1, 1),
                (1, 2, 1, 1),
            ];
            let mut ha_cnt = 0usize;
            for (dr, dc, lr, lc) in rev_horse {
                let ar = r + dr;
                let ac = c + dc;
                if (0..10).contains(&ar) && (0..9).contains(&ac) {
                    horse_attackers[sq].1[ha_cnt] = LegMove {
                        leg: sq_index((r + lr) as usize, (c + lc) as usize) as u8,
                        target: sq_index(ar as usize, ac as usize) as u8,
                    };
                    ha_cnt += 1;
                }
            }
            horse_attackers[sq].0 = ha_cnt as u8;

            // Elephant moves (restricted to own half: Red r >= 5, Black r <= 4)
            let mut em_cnt = 0usize;
            let own_half_red = r >= 5;
            for (dr, dc) in [(-2, -2), (-2, 2), (2, -2), (2, 2)] {
                let nr = r + dr;
                let nc = c + dc;
                if (0..10).contains(&nr) && (0..9).contains(&nc) {
                    let target_same_half = if own_half_red { nr >= 5 } else { nr <= 4 };
                    if target_same_half {
                        elephant_moves[sq].1[em_cnt] = LegMove {
                            leg: sq_index((r + dr / 2) as usize, (c + dc / 2) as usize) as u8,
                            target: sq_index(nr as usize, nc as usize) as u8,
                        };
                        em_cnt += 1;
                    }
                }
            }
            elephant_moves[sq].0 = em_cnt as u8;
        }
    }

    // Build reverse pawn attackers directly from pawn_moves
    for attacker_side in [Side::Red, Side::Black] {
        let defender = attacker_side.opponent();
        for from_sq in 0..NUM_SQUARES {
            let mut targets = pawn_moves[attacker_side.index()][from_sq];
            while let Some(to_sq) = targets.pop_lsb() {
                pawn_attackers[defender.index()][to_sq].set(from_sq);
            }
        }
    }

    AttackTables {
        row_chariot,
        row_cannon_cap,
        col_chariot,
        col_cannon_cap,
        king_moves,
        advisor_moves,
        pawn_moves,
        pawn_attackers,
        horse_moves,
        horse_attackers,
        elephant_moves,
    }
}
