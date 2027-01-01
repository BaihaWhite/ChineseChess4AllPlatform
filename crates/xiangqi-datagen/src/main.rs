//! CLI utility for `xiangqi-core` Perft speed benchmarking and Phase-1 Pikafish distillation helpers.

use std::time::Instant;
use xiangqi_core::Position;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let depth: u32 = args
        .get(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(4);

    let mut pos = Position::initial();
    let t0 = Instant::now();
    let nodes = pos.perft(depth);
    let secs = t0.elapsed().as_secs_f64().max(1e-9);
    let nps = (nodes as f64) / secs;

    println!(
        "Perft({}) = {} nodes in {:.3}s ({:.2}M nodes/s)",
        depth,
        nodes,
        secs,
        nps / 1_000_000.0
    );
}
