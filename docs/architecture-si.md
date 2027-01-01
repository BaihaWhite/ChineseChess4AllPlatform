# 中国象棋超级智能（Xiangqi SI）与全平台架构设计规范

> 分支：`tauri-react-transformer`（归档旧版：`v1.1-compose-nnue` / `rust`）
> 目标：以 **Tauri v2 + React + TypeScript** 打造极轻、现代、全平台原生感的交互前端，底层以 **Rust Cargo Workspace** 统一棋规与双引擎架构，面向 **4×RTX 3080 20GB (80GB VRAM)** 算力底座构建超越全人类棋手并挑战 Pikafish 的中国象棋超级智能（Xiangqi SI）。

---

## 1. 总体架构与核心原则

为同时满足 **全平台端侧离线畅玩（Win/Mac/Linux/Android/iOS）** 与 **4×3080 满血 GPU 超级智能训练/推理**，系统采用 **统一棋规内核 + 双引擎分层 + 训推物理隔离** 架构：

```text
ChineseChess4AllPlatform/
├── Cargo.toml                   # Cargo Workspace（default-members 严格隔离 GPU 依赖）
├── assets/
│   └── opening_book.txt         # 开局库资源（全端共享）
├── crates/
│   ├── xiangqi-protocol/        # 零重依赖通信契约（Board/Move/SearchInfo/WDL/PV/WS/UCCI）
│   ├── xiangqi-core/            # u128 Bitboard 极速规则引擎、中规/亚规禁手裁判、FEN/ICCS/中文纵线记谱、开局库
│   ├── xiangqi-nnue/            # 端侧轻量 CPU 引擎（Alpha-Beta + NNUE，纯 CPU 几 MB 权重，离线秒下）
│   ├── xiangqi-si/              # GPU 超级智能引擎（MCTS + ort/TensorRT + UCCI/WebSocket 服务，隔离于默认/Android构建）
│   └── xiangqi-datagen/         # Perft 压测、Pikafish MultiPV 软标签蒸馏采集、分布式自对弈客户端
├── apps/
│   └── tauri-app/               # Tauri v2 + React + TypeScript + Tailwind CSS 全平台前端
│       ├── src-tauri/           # 仅依赖 xiangqi-core + xiangqi-protocol + xiangqi-nnue（远程 WS 连接 xiangqi-si）
│       └── src/                 # 现代原生感 UI（SVG 拟真棋盘、WDL 胜率条、PV 箭头、中文棋谱复盘）
├── training/                    # PyTorch 2.x 分布式训练（可热插拔 Backbone、DDP、BF16、ONNX 导出、24h 天梯）
│   ├── configs/
│   ├── models/                  # Backbone 热插拔：ResNet+GlobalPooling / 90-Token 2D-Transformer / Hybrid
│   └── legacy_nnue/             # 原有 HalfKP NNUE 训练脚本保留参考
└── docs/
    └── architecture-si.md       # 本文档
```

### 三条不可妥协的工程红线

1. **Android / 端侧构建与 `xiangqi-si` 物理隔离**：
   - `apps/tauri-app/src-tauri/Cargo.toml` **严禁**直接依赖 `xiangqi-si`（不引入 `ort`/CUDA/TensorRT C++ 依赖）。
   - 根目录 `Cargo.toml` 的 `default-members` 只包含纯 Rust 便携 crate；`xiangqi-si` 的 GPU Execution Provider 全部隐藏在 Cargo feature flag 后。
   - 端侧前端连接 4×3080 满血 `xiangqi-si` 一律通过 **WebSocket / HTTP JSON** 或标准 **UCCI** 协议。
2. **模型 Backbone 热插拔，统一 ONNX 张量契约**：
   - 神经网络输入统一为 `(B, C, 10, 9)`（ResNet 直接卷积；Transformer 内部 flatten 为 `(B, 90, C)`）。
   - 输出统一为 `policy_logits`、`wdl_logits (B, 3)` 及训练期 `aux_outputs`。
   - 保证在 15M~25M 中小参数段可零成本对标 **KataGo 风格 ResNet+GlobalPooling** 与 **90-Token 2D-Transformer** 的单位算力 Elo，Rust 推理端无需修改代码。
3. **跨端协议一开始定死“棋谱 + 实时思考细节”**：
   - 所有引擎（本地 `xiangqi-nnue` 与远端 `xiangqi-si`）统一输出 `SearchInfo`：深度 `depth`、`seldepth`、节点数 `nodes`、`nps`、`score_cp`、三态胜率 `wdl`（红胜/和棋/红负）、主变招 `pv`、MultiPV 候选列表、残局库命中 `egtb_hit` 及引擎来源标识。
   - 支持搜索期间高频流式推送，前端直接驱动实时胜率条、主变招箭头与专业复盘界面。

---

## 2. Rust 核心引擎层技术要求

### 2.1 `xiangqi-core`：单整数 `u128` 位棋盘与极速着法生成

- 中国象棋共 $9 \times 10 = 90$ 个交叉点，完整映射入单个 `u128`（`bit = row * 9 + col`，`row ∈ 0..10`，`col ∈ 0..9`）。
- **车/炮行列射线查询**：由于 x86-64 `PEXT` 仅支持 64 位寄存器，不强行对 `u128` 做单指令 PEXT；采用 **行 9-bit / 列 10-bit 掩码查表**（表体积极小，常驻 L1 Cache，跨 x86-64 与 ARM64 手机一致极速）。
- **内建记谱与互操作**：
  - 完整 FEN 解析与导出（含半回合计数与完整回合数）；
  - ICCS 坐标走法（如 `h2e2`）与**标准中文纵线记谱**（如 `炮二平五`、`马八进七`，支持同列双子“前/后”消歧）；
  - 64 位 Zobrist 增量哈希与不可逆历史栈。

### 2.2 原生路径依赖棋规裁判（中规/亚规分阶段落地）

- **不可逆历史栈**：记录自上次吃子或兵卒过河/前进以来的走法轨迹与 Zobrist 哈希。
- **阶段一（基础完整）**：精确判定**长将判负**、**简单无根捉子长捉判负**、**双方不变作和**、**60 回合自然限着**与**老将照面**，并建立 50+ 经典循环局面回归测试用例集。
- **阶段二（竞赛级细则）**：逐步完善中规/亚规关于真捉/假捉、根子保护、兑子、献吃、一将一捉、联攻等完整判例机。
- **历史感知哈希键**：置换表与神经网络评估缓存 Key 混入重复次数与关键历史状态，杜绝跨路径非法复用。

### 2.3 双引擎搜索架构

| 引擎 Crate | 算法与载体 | 典型场景 | 关键设计 |
| :--- | :--- | :--- | :--- |
| `xiangqi-nnue` | Lazy SMP Alpha-Beta + HalfKP NNUE（CPU） | 桌面离线、Android/iOS 手机本地秒下 | 纯 Rust 无重依赖；权重仅几 MB；后续可接收 SI 大模型反向蒸馏数据进一步提力 |
| `xiangqi-si` | 多线程 PUCT MCTS + `ort`/TensorRT FP16（4×3080） | 挑战 Pikafish、强力复盘分析、自对弈训练 | Virtual Loss + Dynamic Batching（64~256）+ Playout Cap Randomization（75% 浅搜 / 25% 深搜） |

> **关于“快慢双脑”的严格约束**：
> 先以纯 MCTS + 神经网络跑通至 3000+ Elo。后续引入 CPU 快脑验证器时，**仅允许做纯连将绝杀验证（Mate Search，深度 3~5 步）**——仅在搜出确定绝杀/必被杀时覆盖神经网络估值，**严禁**用浅层启发式子力评估去覆写神经网络 WDL，避免误杀大局观弃子妙手，并须经 A/B 对弈证实净增 Elo 后合入。

---

## 3. PyTorch 神经网络与训练后端要求（4×RTX 3080 20GB）

### 3.1 参数规模与吞吐校准

- **验证版（Phase 2，强烈建议先从这里起跑）**：
  - Transformer 分支：10~12 层，`d = 384`，12 Heads，~15M~25M 参数（Pre-LN RMSNorm + SwiGLU + 2D Relative Positional Bias + FlashAttention-2）。
  - 对照分支（ResNet+GP）：18~20 Blocks，`c = 256` + KataGo 风格 Global Pooling，~15M~25M 参数。
- **主力版（Phase 3~4）**：
  - 16~20 层，`d = 512`，16 Heads，~60M~80M 参数。
  - **实测算力预期校准**：60M 90-Token 模型单盘面约 11~12 GFLOPs，230W 限功下 RTX 3080 FP16 TensorRT 实测吞吐预期为 **2,500~4,500 盘面/秒/卡**（不虚标 8,000）。

### 3.2 输入编码与多任务输出头

- **统一输入 `(B, C, 10, 9)`**（`C ≈ 128~160`）：
  - 当前盘面 14/15 类棋子 One-Hot；
  - 最近 4~8 步历史盘面叠加；
  - 全局广播通道（行棋方、60 回合无吃子进度、重复局面计数、Contempt 和棋惩罚系数）。
- **多任务输出**：
  - **Policy Head**：Factorized Attention (`90×90` 起终点双线性点积) + 强制 Legal Move Mask（非法置 $-\infty$，零幻觉）。
  - **WDL Value Head**：3 分类概率分布（红胜 / 和棋 / 红负）。
  - **Auxiliary Heads**：剩余步数预测、对手回应预测、预期子力差，大幅提升前期样本效率。

### 3.3 精度、数据供给与显存工程（反过度工程化）

- **训练精度**：PyTorch 2.x 原生 `bfloat16` 混合精度（Ampere 原生加速、无 FP16 溢出隐患）+ FP32 主权重 + DDP 四卡并行。
- **数据供给**：放弃脆弱的“显存手搓 14GB Ring Buffer”，改为 **NVMe mmap / 内存环形样本池 + 位/字节紧凑打包（单样本 < 2KB）+ `pin_memory=True` 后台预取 + GPU 端即时解包**。Batch=1024 传输仅 ~2MB（< 0.2ms），完全零等待且支持稳健断点续训与 DDP 同步。

---

## 4. 四阶段进化流水线与风控

1. **阶段一：Pikafish MultiPV 软标签蒸馏**
   - 改用**固定节点数（20,000~50,000 nodes，MultiPV=4）**替代固定深度，耗时稳定可控。
   - 先用 **500 万~1,000 万** 去重局面跑通“采数据 → 训练 → 导出 ONNX → Rust 推理 → 天梯评测”全闭环，确认无 Bug 后再扩容至 3,000 万~5,000 万盘面。
   - 验证集 Top-1 吻合率进入 55%~65% 平台期即停，防止过拟合死学。
2. **阶段二：混合回放池平滑过渡**
   - 切入 RL 时学习率降至蒸馏末期 1/5，前 50 万步保留 20%~30% 蒸馏样本，待价值头适应真实胜负分布后逐步退场。
3. **阶段三：异步联赛制 RL（3 卡自对弈 + 1 卡训练）**
   - 对手池配比：70% 当前主模型互搏 + 15% 历史快照池（防循环遗忘）+ 15% 限节点 Pikafish 外教（5K~20K 节点，专治战术盲区）。
   - 防偷懒四件套：40% 非平衡开局注入 + 动态 Contempt 和棋惩罚 + 前 16 步温度采样与 Dirichlet 噪声 + 轻量 EGTB 终局直判。
4. **阶段四：同算力架构消融与众包扩展**
   - 锁定单步耗时验证 ResNet vs Transformer vs 混合注意力、Mate Search 开关等架构红利；封装无状态单文件自对弈客户端支持开源算力接入。

### 三层缓存铁律

| 缓存层级 | 内容 | 失效铁律 |
| :--- | :--- | :--- |
| **L1 单局子树** | MCTS 当前局子树 | 仅局内复用于下一步，局终立刻销毁 |
| **L2 NN 评估缓存** | `(历史感知 Zobrist, 权重版本) -> (Policy, WDL)` | 权重热更新到达时一键原子清空（Flush） |
| **L3 经验回放池** | 最近 50 万~200 万盘对局样本 | FIFO 滑动窗口，逐步淘汰早期低水平旧谱 |

### 硬件约束与自动化天梯风控

- **物理供电安全**：启动脚本强制 `nvidia-smi -pl 230`（4 卡总功耗压至 ~1100W 以内，配 ≥1600W 电源），64GB+ 内存，≥2TB NVMe。
- **24 小时刚性考官**：每日抽取最新权重与固定节点 Pikafish（1K / 10K / 50K）在**独立非平衡测试开局集**（与自对弈开局集隔离）跑 200 盘互换红黑，并同步跑 1-node 纯策略基准。
- **自动熔断**：连续 NaN 自动回滚降 LR 30%；“自对弈涨但外部 Pikafish 连续 3 天跌超 20 Elo”触发窝里横警报自动暂停并上调历史池/Pikafish 陪练比例。

---

## 5. 全平台现代前端规范（Tauri v2 + React + TS）

- **轻量原生体验**：桌面端复用系统 WebView，安装包数 MB 级；支持双主题（**新中式温润宣纸红木浅色** & **现代墨韵鎏金深色**，默认跟随系统）。
- **自适应双布局**：
  - 宽屏桌面：左侧自适应居中矢量 SVG 棋盘（木纹渐变、双线外框、楚河汉界、星花、3D 立体棋子、走子滑行与拖拽、PV 虚线箭头），右侧结构化分析栏（双人信息、实时 WDL 胜率条、本地 NNUE / 远端 SI 引擎切换与思考指标、中文纵线棋谱历史与复盘步进）。
  - 竖屏移动（Android/iOS）：顶部紧凑对手信息 + 全宽等比棋盘 + 底部原生工具栏 + 抽屉式棋谱/设置面板。
- **桌面/移动原生细节**：Web Audio API 零依赖木质落子/吃子/将军音效、全套键盘快捷键（`Ctrl/Cmd+Z`、`Ctrl/Cmd+N`、`F` 翻转、`←/→` 复盘、`Esc`）、FEN 一键复制/导入、本地偏好持久化。
