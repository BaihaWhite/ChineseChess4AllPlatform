//! `xiangqi-nnue`: Portable CPU Alpha-Beta + HalfKP NNUE engine for offline Desktop/Mobile play.
//!
//! Zero JNI / CUDA / TensorRT dependencies. Exposes `LocalNnueEngine` implementing the unified
//! `xiangqi-protocol` streaming `SearchInfo` contract (PV, WDL, NPS, Depth, Chinese notation).

pub mod board;
pub mod evaluate;
pub mod nnue;
pub mod search;
pub mod tt;
pub mod types;
pub mod zobrist;

use crate::board::Board;
use crate::search::SearchEngine;
use crate::types::{Move as NnueMove, Side as NnueSide};
use rand::Rng;
use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::Ordering;
use std::time::Instant;
use xiangqi_core::{move_to_dto, pv_iccs_to_chinese, CoreMove, OpeningBook, Position};
use xiangqi_protocol::{EngineKind, MultiPvLine, SearchInfo, SearchRequest, Side, Wdl};

const MATE_THRESHOLD: i32 = 80_000;
const MATE_SCORE: i32 = 90_000;

/// Portable local CPU engine wrapping Lazy SMP Alpha-Beta + NNUE + optional OpeningBook.
pub struct LocalNnueEngine {
    engine: SearchEngine,
    opening_book: Option<OpeningBook>,
}

impl Default for LocalNnueEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl LocalNnueEngine {
    pub fn new() -> Self {
        Self {
            engine: SearchEngine::new(),
            opening_book: None,
        }
    }

    pub fn load_nnue_weights(&mut self, path: &Path) -> bool {
        if let Some(s) = path.to_str() {
            self.engine.reload_nnue(s);
        }
        self.engine.nnue.is_loaded()
    }

    pub fn load_opening_book(&mut self, path: &Path) -> std::io::Result<usize> {
        let book = OpeningBook::from_file(path)?;
        let len = book.len();
        self.opening_book = Some(book);
        Ok(len)
    }

    pub fn is_nnue_loaded(&self) -> bool {
        self.engine.nnue.is_loaded()
    }

    pub fn thread_count(&self) -> usize {
        self.engine.thread_count()
    }

    pub fn cancel(&self) {
        self.engine.cancel();
    }

    /// Run a search on `pos` and stream progressive `SearchInfo` updates to `on_info`.
    pub fn analyze_streaming<F>(
        &mut self,
        pos: &Position,
        req: &SearchRequest,
        mut on_info: F,
    ) -> SearchInfo
    where
        F: FnMut(SearchInfo),
    {
        let t0 = Instant::now();
        let mut core_pos = pos.clone();
        let legal = core_pos.generate_legal_moves();
        let model_label = if self.engine.nnue.is_loaded() {
            "HalfKP-NNUE (CPU)".to_string()
        } else {
            "HCE-AlphaBeta (CPU)".to_string()
        };

        if legal.is_empty() {
            let empty = SearchInfo {
                depth: 0,
                seldepth: 0,
                nodes: 0,
                nps: 0,
                time_ms: 0,
                score_cp: None,
                mate_in: Some(if pos.turn == Side::Red { -1 } else { 1 }),
                wdl: Wdl::from_mate_for_side(-1, pos.turn),
                best_move: None,
                pv: Vec::new(),
                pv_chinese: Vec::new(),
                multipv_lines: Vec::new(),
                egtb_hit: false,
                engine_kind: EngineKind::LocalNnue,
                model_name: Some(model_label),
                is_final: true,
            };
            on_info(empty.clone());
            return empty;
        }

        // 1. Optional beginner random-move noise
        if req.random_move_chance > 0.0
            && rand::thread_rng().gen::<f32>() < req.random_move_chance
        {
            let mv = legal[rand::thread_rng().gen_range(0..legal.len())];
            let pv = vec![mv.to_iccs()];
            let pv_chinese = pv_iccs_to_chinese(pos, &pv);
            let info = SearchInfo {
                depth: 1,
                seldepth: 1,
                nodes: 1,
                nps: 1,
                time_ms: t0.elapsed().as_millis() as u64,
                score_cp: Some(0),
                mate_in: None,
                wdl: Wdl::EVEN,
                best_move: Some(move_to_dto(mv)),
                pv,
                pv_chinese,
                multipv_lines: Vec::new(),
                egtb_hit: false,
                engine_kind: EngineKind::LocalNnue,
                model_name: Some(model_label),
                is_final: true,
            };
            on_info(info.clone());
            return info;
        }

        // 2. Opening book lookup
        if req.use_book {
            if let Some(ref book) = self.opening_book {
                if let Some(book_mv) = book.pick_weighted(pos, &legal) {
                    let noise_override = req.book_random_chance > 0.0
                        && rand::thread_rng().gen::<f32>() < req.book_random_chance;
                    if !noise_override {
                        let pv = vec![book_mv.to_iccs()];
                        let pv_chinese = pv_iccs_to_chinese(pos, &pv);
                        let info = SearchInfo {
                            depth: 0,
                            seldepth: 0,
                            nodes: 1,
                            nps: 1,
                            time_ms: t0.elapsed().as_millis() as u64,
                            score_cp: Some(0),
                            mate_in: None,
                            wdl: Wdl::EVEN,
                            best_move: Some(move_to_dto(book_mv)),
                            pv: pv.clone(),
                            pv_chinese: pv_chinese.clone(),
                            multipv_lines: vec![MultiPvLine {
                                multipv: 1,
                                score_cp: Some(0),
                                mate_in: None,
                                wdl: Wdl::EVEN,
                                pv,
                                pv_chinese,
                            }],
                            egtb_hit: false,
                            engine_kind: EngineKind::OpeningBook,
                            model_name: Some("开局库".to_string()),
                            is_final: true,
                        };
                        on_info(info.clone());
                        return info;
                    }
                }
            }
        }

        // 3. Convert xiangqi-core Position -> legacy NNUE Board
        let bytes = pos.to_90_bytes();
        let mut nnue_board = Board::from_bytes(&bytes);
        nnue_board.current_turn = match pos.turn {
            Side::Red => NnueSide::Red,
            Side::Black => NnueSide::Black,
        };

        let threads = req
            .threads
            .unwrap_or_else(|| self.engine.thread_count())
            .max(1);
        let max_depth = req.depth.clamp(1, 32) as i32;
        let total_budget_ms = req.time_ms.max(100);

        // Progressive depth stages to stream live SearchInfo updates to the UI while keeping
        // the transposition table warm across iterations.
        let mut stage_depths: Vec<i32> = Vec::new();
        let mut d = 2.min(max_depth);
        while d < max_depth {
            stage_depths.push(d);
            d = if d < 6 { d + 2 } else { d + 1 };
        }
        stage_depths.push(max_depth);

        let mut latest_info: Option<SearchInfo> = None;

        for (idx, &stage_d) in stage_depths.iter().enumerate() {
            let elapsed = t0.elapsed().as_millis() as u64;
            if idx > 0 && elapsed >= total_budget_ms {
                break;
            }
            let remaining = total_budget_ms.saturating_sub(elapsed).max(50);
            let is_last_stage = idx + 1 == stage_depths.len();

            let best = self.engine.search_with_threads(
                &mut nnue_board,
                stage_d,
                remaining,
                &req.history_hashes,
                threads,
            );

            let elapsed_now = t0.elapsed().as_millis().max(1) as u64;
            let nodes = self.engine.last_nodes;
            let nps = nodes.saturating_mul(1000) / elapsed_now;
            let raw_score = self.engine.last_search_score;
            let completed_depth = self.engine.last_completed_depth.max(1) as u32;

            let best_core = best
                .map(|m| CoreMove::from_coords(m.from_row, m.from_col, m.to_row, m.to_col))
                .filter(|m| legal.contains(m))
                .or_else(|| legal.first().copied());

            let pv_moves = match best {
                Some(m) => self.extract_pv(&nnue_board, m, 8),
                None => Vec::new(),
            };
            let pv: Vec<String> = if !pv_moves.is_empty() {
                pv_moves
                    .iter()
                    .map(|m| CoreMove::from_coords(m.from_row, m.from_col, m.to_row, m.to_col).to_iccs())
                    .collect()
            } else {
                best_core.iter().map(|m| m.to_iccs()).collect()
            };
            let pv_chinese = pv_iccs_to_chinese(pos, &pv);

            let (score_cp, mate_in, wdl) = convert_score(raw_score, pos.turn);

            let info = SearchInfo {
                depth: completed_depth,
                seldepth: completed_depth + 2,
                nodes,
                nps,
                time_ms: elapsed_now,
                score_cp,
                mate_in,
                wdl,
                best_move: best_core.map(move_to_dto),
                pv: pv.clone(),
                pv_chinese: pv_chinese.clone(),
                multipv_lines: vec![MultiPvLine {
                    multipv: 1,
                    score_cp,
                    mate_in,
                    wdl,
                    pv,
                    pv_chinese,
                }],
                egtb_hit: false,
                engine_kind: EngineKind::LocalNnue,
                model_name: Some(model_label.clone()),
                is_final: false,
            };

            on_info(info.clone());
            latest_info = Some(info);

            if is_last_stage
                || mate_in.is_some()
                || elapsed_now >= total_budget_ms * 3 / 4
                || self.engine.last_nodes == 1
            {
                break;
            }
        }

        let mut final_info = latest_info.unwrap_or_else(|| {
            let mv = legal[0];
            let pv = vec![mv.to_iccs()];
            let pv_chinese = pv_iccs_to_chinese(pos, &pv);
            SearchInfo {
                depth: 1,
                seldepth: 1,
                nodes: 1,
                nps: 1,
                time_ms: t0.elapsed().as_millis() as u64,
                score_cp: Some(0),
                mate_in: None,
                wdl: Wdl::EVEN,
                best_move: Some(move_to_dto(mv)),
                pv,
                pv_chinese,
                multipv_lines: Vec::new(),
                egtb_hit: false,
                engine_kind: EngineKind::LocalNnue,
                model_name: Some(model_label),
                is_final: true,
            }
        });
        final_info.is_final = true;
        on_info(final_info.clone());
        final_info
    }

    fn extract_pv(&self, root: &Board, first_move: NnueMove, max_len: usize) -> Vec<NnueMove> {
        let mut pv = Vec::with_capacity(max_len);
        let mut b = root.clone();
        let mut seen = HashSet::new();
        seen.insert(b.zobrist_hash);

        let mut next = Some(first_move);
        while let Some(mv) = next {
            if pv.len() >= max_len {
                break;
            }
            let legal = b.generate_legal_moves();
            if !legal.contains(&mv) {
                break;
            }
            pv.push(mv);
            b.make_move(mv);
            if !seen.insert(b.zobrist_hash) {
                break;
            }
            next = self.engine.tt.probe(b.zobrist_hash).and_then(|e| e.best_move);
        }
        pv
    }

    /// Unused helper kept to ensure `Ordering` import stays clean across builds.
    #[allow(dead_code)]
    fn _check_atomic(&self) -> Ordering {
        Ordering::Relaxed
    }
}

fn convert_score(raw_score: i32, side_to_move: Side) -> (Option<i32>, Option<i32>, Wdl) {
    if raw_score.abs() >= MATE_THRESHOLD {
        let plies = (MATE_SCORE - raw_score.abs()).max(1);
        let signed_plies_for_stm = if raw_score > 0 { plies } else { -plies };
        let red_mate = match side_to_move {
            Side::Red => signed_plies_for_stm,
            Side::Black => -signed_plies_for_stm,
        };
        (
            None,
            Some(red_mate),
            Wdl::from_mate_for_side(signed_plies_for_stm, side_to_move),
        )
    } else {
        let red_cp = match side_to_move {
            Side::Red => raw_score,
            Side::Black => -raw_score,
        };
        (
            Some(red_cp),
            None,
            Wdl::from_cp_for_side(raw_score, side_to_move),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_local_nnue_streaming_search() {
        let mut engine = LocalNnueEngine::new();
        let pos = Position::initial();
        let req = SearchRequest {
            fen: pos.to_fen(),
            history_hashes: Vec::new(),
            depth: 3,
            time_ms: 2000,
            multipv: 1,
            use_book: false,
            random_move_chance: 0.0,
            book_random_chance: 0.0,
            threads: Some(2),
        };

        let mut updates = 0usize;
        let final_info = engine.analyze_streaming(&pos, &req, |_info| {
            updates += 1;
        });

        assert!(updates >= 2, "Should stream progress updates before final");
        assert!(final_info.is_final);
        assert!(final_info.best_move.is_some());
        assert!(!final_info.pv.is_empty());
        assert!(!final_info.pv_chinese.is_empty());
    }
}
