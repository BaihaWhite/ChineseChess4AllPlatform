# ChineseChess4AllPlatform — Xiangqi Studio & Xiangqi SI

> **分支**：`tauri-react-transformer`（v1 Compose Multiplatform 旧版已归档在 `rust` 分支与 `v1.1-compose-nnue` 标签）

跨平台现代中国象棋应用与超级智能研究平台：**Tauri v2 + React + TypeScript + Tailwind CSS** 全平台轻量化原生前端，底层由 **Rust Cargo Workspace** 统一驱动棋规内核、端侧 NNUE 离线引擎与面向 4×RTX 3080 的 **Xiangqi SI** 超级智能训练/推理后端。

---

## 目录架构

```text
ChineseChess4AllPlatform/
├── Cargo.toml                   # Cargo Workspace（default-members 隔离 GPU/TensorRT 依赖）
├── assets/
│   └── opening_book.txt         # 全平台共享开局库（与 xiangqi-core 哈希完全兼容）
├── crates/
│   ├── xiangqi-protocol/        # 统一跨端协议契约（BoardSnapshot / SearchInfo / WDL / PV / WS）
│   ├── xiangqi-core/            # u128 位棋盘、行列查表着法生成、中文纵线记谱、长将长捉裁判、开局库
│   ├── xiangqi-nnue/            # 端侧纯 CPU Alpha-Beta + HalfKP NNUE 引擎（零重依赖，桌面/手机离线秒下）
│   ├── xiangqi-si/              # GPU 超级智能引擎（MCTS + ort/TensorRT，独立构建，绝不污染移动端）
│   └── xiangqi-datagen/         # Perft 性能压测与 Pikafish MultiPV 数据蒸馏工具
├── apps/
│   └── tauri-app/               # Tauri v2 + React 19 + TS + Tailwind v4 全平台前端
│       ├── src-tauri/           # Rust 宿主（仅依赖 core/protocol/nnue，远程 WS 直连 xiangqi-si）
│       └── src/                 # 宣纸浅色 / 墨韵深色双主题、高质感 SVG 棋盘、WDL 评估条、中文复盘
├── training/
│   ├── configs/                 # ResNet+GP (20M) / 90-Token 2D Transformer (25M) 热插拔配置
│   ├── models/xiangqi_net.py    # 统一 (B, C, 10, 9) -> (Policy 90x90, WDL 3, Aux) 契约
│   └── legacy_nnue/             # v1 HalfKP NNUE 训练脚本归档
└── docs/
    └── architecture-si.md       # 完整后端架构与工程规范报告
```

---

## 快速开发与构建

### 1. Rust 内核测试 & Perft 压测

```bash
# 运行全部便携 crate 单元测试（Perft、FEN、中文纵线记谱、长将裁判、NNUE 流式搜索）
cargo test

# Perft 速度基准测试（Release 模式）
cargo run --release -p xiangqi-datagen -- 4

# 单独校验 GPU 超级智能 crate（不影响默认/移动端构建）
cargo check -p xiangqi-si
```

### 2. 前端开发与预览（React + Vite）

```bash
cd apps/tauri-app
npm install

# 纯浏览器热重载开发预览（自带轻量 JS 回退内核，随时调 UI）
npm run dev

# 生产类型检查与打包
npm run build
```

### 3. Tauri v2 原生桌面 / Android 打包

```bash
cd apps/tauri-app

# 桌面端原生运行（Linux 需先安装 libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev）
npm run tauri dev
npm run tauri build

# Android 原生构建（仅编译便携纯 Rust crate，自动隔离 xiangqi-si GPU 依赖）
npm run tauri android init
npm run tauri android dev
```

---

## 核心特性

- **双引擎无感切换**：本地端侧自带 `xiangqi-nnue`（纯 CPU 离线畅玩）；在前端“引擎设置”中填入 WebSocket 地址即可一键接入 4×RTX 3080 的 `xiangqi-si` 满血引擎。
- **现代新中式双主题**：宣纸红木浅色 / 墨韵鎏金深色（跟随系统自动切换），桌面自适应双栏布局与移动端底部原生工具栏。
- **高质感 SVG 棋盘**：双线外框、楚河汉界、14 处炮兵星花、立体木质棋子、点击与拖拽双模式走子、实时主变招（PV）箭头与将军脉冲动效。
- **专业复盘体验**：实时红/和/黑 WDL 三态胜率条、中文纵线记谱（`炮二平五`）、键盘方向键步进复盘、FEN 一键导入导出、Web Audio 零依赖木质音效。
