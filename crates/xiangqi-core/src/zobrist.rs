//! Deterministic 64-bit Zobrist hashing and history-aware key mixing.

use std::sync::OnceLock;
use xiangqi_protocol::{PieceType, Side};

struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    const fn next(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9e3779b97f4a7c15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
        z ^ (z >> 31)
    }
}

pub struct ZobristKeys {
    /// `[side 0..2][piece_type 0..7][sq 0..90]`
    pub piece: [[[u64; 90]; 7]; 2],
    pub side_to_move: u64,
    /// Mixing keys for path-dependent repetition counts (0..4).
    pub repeat_count: [u64; 4],
    /// Mixing keys for consecutive-check state.
    pub check_streak: [u64; 4],
}

static KEYS: OnceLock<ZobristKeys> = OnceLock::new();

#[inline]
pub fn keys() -> &'static ZobristKeys {
    KEYS.get_or_init(|| {
        let mut rng = SplitMix64 { state: 20270101u64 };
        let mut piece = [[[0u64; 90]; 7]; 2];
        for side in 0..2 {
            for pt in 0..7 {
                for sq in 0..90 {
                    piece[side][pt][sq] = rng.next();
                }
            }
        }
        let side_to_move = rng.next();
        let repeat_count = [0, rng.next(), rng.next(), rng.next()];
        let check_streak = [0, rng.next(), rng.next(), rng.next()];
        ZobristKeys {
            piece,
            side_to_move,
            repeat_count,
            check_streak,
        }
    })
}

#[inline]
pub fn piece_key(side: Side, pt: PieceType, sq: usize) -> u64 {
    keys().piece[side.index()][pt.index()][sq]
}

/// Mix repetition count and check-streak features into a base Zobrist hash so TT / NN eval
/// caches never illegally reuse cross-path scores near forbidden repetition cycles.
#[inline]
pub fn history_aware_key(base_hash: u64, repeat_count: usize, check_streak: usize) -> u64 {
    let k = keys();
    base_hash
        ^ k.repeat_count[repeat_count.min(3)]
        ^ k.check_streak[check_streak.min(3)]
}
