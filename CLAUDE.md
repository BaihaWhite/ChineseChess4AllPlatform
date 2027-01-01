# CLAUDE.md

This file provides guidance for coding agents working on the `tauri-react-transformer` branch.

## Project Overview

All-platform Chinese Chess (Xiangqi) studio and Super-Intelligence (Xiangqi SI) platform:
- **Frontend (`apps/tauri-app`)**: Tauri v2 + React 19 + TypeScript + Tailwind CSS v4 (Windows, macOS, Linux, Android, iOS).
- **Rust Workspace (`crates/`)**:
  - `xiangqi-protocol`: Shared zero-heavy-dep serde types (`BoardSnapshot`, `SearchInfo`, `Wdl`, `MultiPvLine`, `RemoteSiMessage`).
  - `xiangqi-core`: `u128` bitboard + L1-cached row/col lookup move generator, FEN/ICCS/Chinese notation, path-dependent repetition referee, opening book.
  - `xiangqi-nnue`: Portable CPU Lazy SMP Alpha-Beta + HalfKP NNUE engine with streaming `SearchInfo` callbacks.
  - `xiangqi-si`: GPU MCTS + ONNX/TensorRT Super-Intelligence crate (**strictly isolated** from `default-members` and `apps/tauri-app`).
  - `xiangqi-datagen`: Perft benchmark & Pikafish MultiPV distillation tooling.
- **Training (`training/`)**: PyTorch 2.x pluggable-backbone training pipeline (`resnet_gp` & `transformer_2d` sharing identical `(B, C, 10, 9) -> (policy 90x90, wdl 3)` tensor contract).

## Architectural Guardrails

1. **NEVER** add `xiangqi-si` (or `ort`/CUDA/TensorRT) as a dependency of `apps/tauri-app/src-tauri` or root `default-members`. Tauri communicates with remote GPU `xiangqi-si` strictly via WebSocket (`RemoteSiMessage`) or UCCI.
2. **WDL perspective**: `Wdl { red_win, draw, black_win }` and `SearchInfo.score_cp` / `mate_in` are ALWAYS normalized from **Red's perspective** (`+` favors Red).
3. **Fast-brain constraint**: Any future CPU tactical verifier in `xiangqi-si` may ONLY override NN WDL for proven forced checkmate (Mate Search), never with heuristic material scores.
4. See [docs/architecture-si.md](docs/architecture-si.md) for the complete architecture specification.

## Common Commands

```bash
# Rust tests & Perft benchmark (never pulls GPU/GTK deps)
cargo test
cargo check -p xiangqi-si
cargo run --release -p xiangqi-datagen -- 4

# Frontend typecheck & build
cd apps/tauri-app && npm run build
cd apps/tauri-app && npm run dev

# PyTorch model sanity check
python3 -m py_compile training/models/xiangqi_net.py
```
