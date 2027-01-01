# CLAUDE.md

This file provides guidance for coding agents working on the `tauri-react-transformer` branch.

## Project Overview

All-platform Chinese Chess (Xiangqi) studio and future Super-Intelligence (Xiangqi SI) platform:
- **Frontend (`apps/tauri-app`)**: Tauri v2 + React 19 + TypeScript + Tailwind CSS v4 (Windows, macOS, Linux, Android, iOS).
  - Unlocked modes: Pass-and-Play PvP (dual clocks + 180° face-to-face piece rotation + draw/resign + PGN), Full LAN Multiplayer (UDP auto-discovery + manual IP:Port direct connect + real-time TCP framing + undo/draw/rematch/chat negotiation), and Study/Endgame Replay.
  - AI mode is intentionally locked ("Xiangqi SI training in progress") — legacy NNUE has been completely removed.
- **Rust Workspace (`crates/`)**:
  - `xiangqi-protocol`: Shared serde types (`BoardSnapshot`, `TimeControl`, `LanPeer`/`LanInvite`/`LanEvent`, and future SI `SearchInfo`/`Wdl`).
  - `xiangqi-core`: `u128` bitboard + L1-cached row/col lookup move generator, FEN/ICCS/Chinese notation, PGN export, path-dependent repetition referee, opening book.
  - `xiangqi-net`: Async `tokio` LAN multiplayer engine (UDP discovery + NDJSON full-duplex TCP match session).
  - `xiangqi-si`: GPU MCTS + ONNX/TensorRT Super-Intelligence crate (**strictly isolated** from `default-members` and `apps/tauri-app`).
  - `xiangqi-datagen`: Perft benchmark & Pikafish MultiPV distillation tooling.
- **Training (`training/`)**: PyTorch 2.x pluggable-backbone training pipeline (`resnet_gp` & `transformer_2d` sharing `(B, C, 10, 9) -> (policy 90x90, wdl 3)`).

## Architectural Guardrails

1. **NEVER** add `xiangqi-si` (or `ort`/CUDA/TensorRT) to `apps/tauri-app/src-tauri` or root `default-members`.
2. **NEVER** reintroduce legacy Kotlin/Gradle or legacy `xiangqi-nnue` code; v1 is archived at tag `v1.1-compose-nnue`.
3. See [docs/architecture-si.md](docs/architecture-si.md) for the complete architecture specification.

## Common Commands

```bash
cargo test
cargo check -p xiangqi-si
cargo run --release -p xiangqi-datagen -- 4
cd apps/tauri-app && npm run build
```
