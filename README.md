# ChineseChess4AllPlatform — Xiangqi Studio & Xiangqi SI

> **分支**：`tauri-react-transformer`（v1 Compose Multiplatform + 旧 NNUE 已归档在 `rust` 分支与 `v1.1-compose-nnue` 标签）

跨平台现代中国象棋应用与超级智能研究平台：**Tauri v2 + React 19 + TypeScript + Tailwind CSS v4** 全平台轻量化原生前端，底层由 **Rust Cargo Workspace** 驱动统一棋规内核、全异步局域网实时联机，并预留面向 **4×RTX 3080** 的 **Xiangqi SI** 超级智能训练/推理后端。

---

## 当前解锁功能

- **面对面双人对战（已解锁）**：
  - 双人专业棋钟（无限 / `5+3` 快棋 / `10+5` 包干 / `20分` 慢棋，支持加秒、暂停与超时判负）
  - **桌面平放对坐模式**：开启后上方棋子文字自动旋转 180°，方便两人平放平板/手机正向读子
  - 完整中文纵线记谱（`炮二平五`）、步进复盘、悔棋、协议和棋、认输、FEN/PGN 一键复制导出
- **局域网实时联机（已完整重构解锁）**：
  - 纯 Rust `tokio` 异步驱动（`crates/xiangqi-net`），告别旧版轮询与主线程阻塞
  - **UDP 自动广播发现 + 手动 `IP:Port` 直连**（校园网/手机热点禁广播照样秒连）
  - 单条全双工 NDJSON 长连接 TCP 承载：发起挑战（执红/执黑/随机 + 棋钟规则）→ 接受/婉拒 → 毫秒级落子同步 → 在线协商悔棋/提和/认输/交换先后手再来一局 → 快捷礼貌短语 → 心跳与掉线提醒
- **推演复盘与经典残局（已解锁）**：
  - 自由双边推演、内置经典残局预设（马后炮、铁门栓、单车破双士、双车错等）、FEN 导入导出与中文 PGN 导出
- **人机对战（锁定 · Xiangqi SI 训练中）**：
  - 已彻底清理旧版失败 NNUE，等待 4×RTX 3080 训练出新一代 `Xiangqi SI` 模型后无缝接入

---

## 目录架构

```text
ChineseChess4AllPlatform/
├── Cargo.toml                   # Cargo Workspace（default-members 隔离 GPU/TensorRT 依赖）
├── assets/
│   └── opening_book.txt         # 共享开局库（与 xiangqi-core 哈希完全兼容）
├── crates/
│   ├── xiangqi-protocol/        # 统一跨端协议契约（Board/Clock/LAN/Future SI）
│   ├── xiangqi-core/            # u128 位棋盘、行列查表、中文纵线记谱、PGN、长将长捉裁判、开局库
│   ├── xiangqi-net/             # 跨平台异步局域网联机引擎（UDP 发现 + NDJSON 长连接 TCP）
│   ├── xiangqi-si/              # GPU 超级智能引擎（MCTS + ort/TensorRT，独立构建，绝不污染移动端）
│   └── xiangqi-datagen/         # Perft 性能压测与阶段一 Pikafish MultiPV 数据蒸馏工具
├── apps/
│   └── tauri-app/               # Tauri v2 + React 19 + TS + Tailwind v4 全平台前端
├── training/
│   ├── configs/                 # ResNet+GP (20M) / 90-Token 2D Transformer (25M) 热插拔配置
│   └── models/xiangqi_net.py    # 统一 (B, C, 10, 9) -> (Policy 90x90, WDL 3, Aux) 契约
└── docs/
    └── architecture-si.md       # 完整后端架构与工程规范报告
```

---

## 快速开发与测试

```bash
# 1. Rust 内核 + 局域网双节点端到端集成测试
cargo test
cargo check -p xiangqi-si
cargo run --release -p xiangqi-datagen -- 4

# 2. React 前端开发预览（支持同浏览器开两个标签页体验实时多端联机！）
cd apps/tauri-app
npm install
npm run dev
npm run build

# 3. Tauri v2 原生桌面 / Android 打包
cd apps/tauri-app
npm run tauri dev
npm run tauri build
npm run tauri android init && npm run tauri android dev
```
