//! `xiangqi-si`: GPU Super-Intelligence MCTS + Neural Network Inference Engine.
//!
//! Designed for the 4xRTX 3080 (20GB VRAM) workstation. Exposes standard UCCI and WebSocket
//! (`xiangqi_protocol::RemoteSiMessage`) interfaces so `apps/tauri-app` connects remotely
//! without ever pulling CUDA/TensorRT/ort dependencies into desktop or Android bundles.

use xiangqi_core::Position;
use xiangqi_protocol::{EngineKind, SearchInfo, SearchRequest, Wdl};

/// Configuration for PUCT MCTS + Dynamic Batching + optional pure Mate-Search verifier.
#[derive(Clone, Debug)]
pub struct SiConfig {
    pub model_onnx_path: String,
    pub batch_size: usize,
    pub batch_timeout_us: u64,
    pub c_puct: f32,
    pub num_search_threads: usize,
    pub eval_cache_mb: usize,
    /// Strict safety guardrail: fast brain ONLY verifies forced mate (3-5 ply checkmate),
    /// NEVER overwrites NN WDL with heuristic material scores.
    pub enable_mate_verifier: bool,
    pub mate_verifier_depth: u8,
}

impl Default for SiConfig {
    fn default() -> Self {
        Self {
            model_onnx_path: "models/xiangqi_si_latest.onnx".into(),
            batch_size: 128,
            batch_timeout_us: 200,
            c_puct: 1.8,
            num_search_threads: 12,
            eval_cache_mb: 16_384,
            enable_mate_verifier: false,
            mate_verifier_depth: 4,
        }
    }
}

/// Unified neural evaluator trait — keeps MCTS completely decoupled from backbone architecture
/// (`ResNet+GlobalPooling` vs `90-Token 2D-Transformer` vs `Hybrid`) as long as ONNX tensors
/// follow the `(B, C, 10, 9) -> (policy, wdl)` contract.
pub trait NeuralEvaluator: Send + Sync {
    fn model_name(&self) -> &str;
    /// Evaluate a batch of positions, returning `(policy_logits_90x90, wdl)` per position.
    fn eval_batch(&self, positions: &[Position]) -> Vec<(Vec<f32>, Wdl)>;
}

/// Placeholder uniform evaluator for Phase 1 pipeline bring-up and unit tests without GPU.
pub struct UniformMockEvaluator;

impl NeuralEvaluator for UniformMockEvaluator {
    fn model_name(&self) -> &str {
        "uniform-mock-v0"
    }

    fn eval_batch(&self, positions: &[Position]) -> Vec<(Vec<f32>, Wdl)> {
        positions
            .iter()
            .map(|_| (vec![0.0f32; 90 * 90], Wdl::EVEN))
            .collect()
    }
}

pub struct SiEngine {
    pub config: SiConfig,
    evaluator: Box<dyn NeuralEvaluator>,
}

impl SiEngine {
    pub fn new(config: SiConfig, evaluator: Box<dyn NeuralEvaluator>) -> Self {
        Self { config, evaluator }
    }

    pub fn search(&self, pos: &Position, req: &SearchRequest) -> SearchInfo {
        let mut p = pos.clone();
        let legal = p.generate_legal_moves();
        let (_, wdl) = self
            .evaluator
            .eval_batch(&[pos.clone()])
            .into_iter()
            .next()
            .unwrap_or_else(|| (Vec::new(), Wdl::EVEN));

        let best = legal.first().copied();
        let pv: Vec<String> = best.iter().map(|m| m.to_iccs()).collect();
        let pv_chinese = xiangqi_core::pv_iccs_to_chinese(pos, &pv);

        SearchInfo {
            depth: req.depth.min(1),
            seldepth: 1,
            nodes: 1,
            nps: 1,
            time_ms: 1,
            score_cp: Some(0),
            mate_in: None,
            wdl,
            best_move: best.map(xiangqi_core::move_to_dto),
            pv,
            pv_chinese,
            multipv_lines: Vec::new(),
            egtb_hit: false,
            engine_kind: EngineKind::RemoteSi,
            model_name: Some(self.evaluator.model_name().to_string()),
            is_final: true,
        }
    }
}
