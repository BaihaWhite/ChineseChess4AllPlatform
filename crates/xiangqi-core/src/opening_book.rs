//! Fast binary-searched OpeningBook loader compatible with `assets/opening_book.txt`.
//!
//! Uses the exact Kotlin XorWow PRNG Zobrist key table so the existing 33MB opening book
//! works seamlessly without regeneration.

use crate::bitboard::{sq_index, CoreMove};
use crate::position::Position;
use rand::Rng;
use std::sync::OnceLock;
use xiangqi_protocol::{PieceType, Side};

/// Exact reproduction of Kotlin's `kotlin.random.XorWowRandom` for opening book hash compatibility.
struct KotlinXorWow {
    x: i32,
    y: i32,
    z: i32,
    w: i32,
    v: i32,
    addend: i32,
}

impl KotlinXorWow {
    fn from_seed(seed: i64) -> Self {
        let seed1 = seed as i32;
        let seed2 = (seed >> 32) as i32;
        let mut rng = Self {
            x: seed1,
            y: seed2,
            z: 0,
            w: 0,
            v: !seed1,
            addend: (seed1 << 10) ^ (((seed2 as u32) >> 4) as i32),
        };
        for _ in 0..64 {
            rng.next_int();
        }
        rng
    }

    fn next_int(&mut self) -> i32 {
        let mut t = self.x;
        t ^= ((t as u32) >> 2) as i32;
        self.x = self.y;
        self.y = self.z;
        self.z = self.w;
        let v0 = self.v;
        self.w = v0;
        t = (t ^ (t << 1)) ^ v0 ^ (v0 << 4);
        self.v = t;
        self.addend = self.addend.wrapping_add(362437);
        t.wrapping_add(self.addend)
    }

    fn next_long(&mut self) -> u64 {
        let hi = (self.next_int() as i64) << 32;
        let lo = self.next_int() as i64;
        hi.wrapping_add(lo) as u64
    }
}

struct BookZobristTable {
    /// `[kotlin_ptype_ordinal 0..8][kotlin_side_ordinal 0..2][row 0..10][col 0..9]`
    piece: [[[[u64; 9]; 10]; 2]; 8],
    side_to_move: u64,
}

static BOOK_ZOBRIST: OnceLock<BookZobristTable> = OnceLock::new();

fn book_zobrist_table() -> &'static BookZobristTable {
    BOOK_ZOBRIST.get_or_init(|| {
        let mut rng = KotlinXorWow::from_seed(20240101);
        let mut piece = [[[[0u64; 9]; 10]; 2]; 8];
        for pt in 0..8 {
            for side in 0..2 {
                for r in 0..10 {
                    for c in 0..9 {
                        piece[pt][side][r][c] = rng.next_long();
                    }
                }
            }
        }
        let mut side_rng = KotlinXorWow::from_seed(20240102);
        let side_to_move = side_rng.next_long();
        BookZobristTable {
            piece,
            side_to_move,
        }
    })
}

/// Compute the legacy opening book Zobrist hash for `pos`.
pub fn book_hash(pos: &Position) -> u64 {
    let tbl = book_zobrist_table();
    let mut h = 0u64;
    for r in 0..10 {
        for c in 0..9 {
            if let Some(p) = pos.mailbox[sq_index(r, c)] {
                let pt_ord = match p.piece_type {
                    PieceType::King => 1,
                    PieceType::Advisor => 2,
                    PieceType::Elephant => 3,
                    PieceType::Horse => 4,
                    PieceType::Chariot => 5,
                    PieceType::Cannon => 6,
                    PieceType::Pawn => 7,
                };
                let side_ord = match p.side {
                    Side::Red => 0,
                    Side::Black => 1,
                };
                h ^= tbl.piece[pt_ord][side_ord][r][c];
            }
        }
    }
    if pos.turn == Side::Black {
        h ^= tbl.side_to_move;
    }
    h
}

#[derive(Clone, Debug, Default)]
pub struct OpeningBook {
    entries: Vec<(u64, Vec<(CoreMove, u32)>)>,
}

impl OpeningBook {
    pub fn from_str(data: &str) -> Self {
        let mut entries: Vec<(u64, Vec<(CoreMove, u32)>)> = Vec::new();
        for line in data.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Some((hash_hex, moves_str)) = trimmed.split_once(':') else {
                continue;
            };
            let Ok(hash) = u64::from_str_radix(hash_hex, 16) else {
                continue;
            };
            let mut moves = Vec::new();
            for part in moves_str.split(';') {
                if part.is_empty() {
                    continue;
                }
                let Some((coords_str, count_str)) = part.rsplit_once('=') else {
                    continue;
                };
                let Ok(count) = count_str.parse::<u32>() else {
                    continue;
                };
                let coords: Vec<u8> = coords_str
                    .split(',')
                    .filter_map(|s| s.parse::<u8>().ok())
                    .collect();
                if coords.len() == 4 && coords[0] < 10 && coords[1] < 9 && coords[2] < 10 && coords[3] < 9 {
                    moves.push((
                        CoreMove::from_coords(coords[0], coords[1], coords[2], coords[3]),
                        count.max(1),
                    ));
                }
            }
            if !moves.is_empty() {
                entries.push((hash, moves));
            }
        }
        entries.sort_unstable_by_key(|(h, _)| *h);
        Self { entries }
    }

    pub fn from_file(path: &std::path::Path) -> std::io::Result<Self> {
        let content = std::fs::read_to_string(path)?;
        Ok(Self::from_str(&content))
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    pub fn probe(&self, pos: &Position) -> &[(CoreMove, u32)] {
        let h = book_hash(pos);
        match self.entries.binary_search_by_key(&h, |(k, _)| *k) {
            Ok(idx) => &self.entries[idx].1,
            Err(_) => &[],
        }
    }

    /// Weighted-random pick among legal book moves.
    pub fn pick_weighted(&self, pos: &Position, legal: &[CoreMove]) -> Option<CoreMove> {
        let candidates: Vec<(CoreMove, u32)> = self
            .probe(pos)
            .iter()
            .copied()
            .filter(|(m, _)| legal.contains(m))
            .collect();
        if candidates.is_empty() {
            return None;
        }
        let total: u64 = candidates.iter().map(|(_, w)| *w as u64).sum();
        if total == 0 {
            return Some(candidates[0].0);
        }
        let mut pick = rand::thread_rng().gen_range(0..total);
        for (m, w) in candidates {
            if pick < w as u64 {
                return Some(m);
            }
            pick -= w as u64;
        }
        None
    }
}
