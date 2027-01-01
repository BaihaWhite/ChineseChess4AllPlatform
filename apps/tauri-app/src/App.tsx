import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Cpu,
  Eye,
  FileCode2,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import {
  BoardSnapshot,
  DIFFICULTIES,
  DifficultyConfig,
  EngineRuntimeStatus,
  EngineTarget,
  GameMode,
  MoveDto,
  PIECE_GLYPHS,
  RemoteSiConnectionInfo,
  SearchInfo,
  Side,
  ThemeMode,
} from './types/protocol';
import { engineClient, isTauriRuntime } from './services/engineClient';
import { INITIAL_FEN, parseFenBoard } from './services/browserFallback';
import { soundEngine } from './services/sound';
import { ChessBoard } from './components/ChessBoard';
import { WdlBar } from './components/WdlBar';
import { InspectorPanel } from './components/InspectorPanel';
import { EngineModal, FenModal } from './components/Modals';

function iccsToMoveDto(iccs: string): MoveDto | null {
  if (iccs.length !== 4) return null;
  const fc = iccs.charCodeAt(0) - 97;
  const fr = 9 - (iccs.charCodeAt(1) - 48);
  const tc = iccs.charCodeAt(2) - 97;
  const tr = 9 - (iccs.charCodeAt(3) - 48);
  if (fc < 0 || fc > 8 || tc < 0 || tc > 8 || fr < 0 || fr > 9 || tr < 0 || tr > 9) {
    return null;
  }
  return { fromRow: fr, fromCol: fc, toRow: tr, toCol: tc, iccs };
}

function getStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [mode, setMode] = useState<GameMode>(() => getStored('xq_mode', 'vsAi'));
  const [playerSide, setPlayerSide] = useState<Side>('red');
  const [difficulty, setDifficulty] = useState<DifficultyConfig>(() => {
    const savedId = getStored<string>('xq_diff', 'intermediate');
    return DIFFICULTIES.find((d) => d.id === savedId) ?? DIFFICULTIES[1];
  });
  const [flipped, setFlipped] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStored('xq_theme', 'system'));
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getStored('xq_sound', true));
  const [showCoords, setShowCoords] = useState<boolean>(() => getStored('xq_coords', true));
  const [showPvArrow, setShowPvArrow] = useState<boolean>(() => getStored('xq_pv_arrow', true));

  const [engineTarget, setEngineTarget] = useState<EngineTarget>(() =>
    getStored('xq_engine_target', 'local')
  );
  const [localStatus, setLocalStatus] = useState<EngineRuntimeStatus>({
    nnueLoaded: false,
    openingBookEntries: 0,
    threads: 4,
  });
  const [remoteSi, setRemoteSi] = useState<RemoteSiConnectionInfo>({
    url: getStored('xq_remote_url', 'ws://127.0.0.1:8765/ws'),
    connected: false,
    modelName: null,
    gpuDevices: [],
    latencyMs: null,
    error: null,
  });

  const [aiThinking, setAiThinking] = useState(false);
  const [searchInfo, setSearchInfo] = useState<SearchInfo | null>(null);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [checkBannerKey, setCheckBannerKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const [engineModalOpen, setEngineModalOpen] = useState(false);
  const [fenModalOpen, setFenModalOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const searchGenerationRef = useRef(0);
  const isTauri = useMemo(() => isTauriRuntime(), []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  // Persist user preferences & apply resolved theme
  useEffect(() => {
    soundEngine.enabled = soundEnabled;
    window.localStorage.setItem('xq_sound', JSON.stringify(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    window.localStorage.setItem('xq_mode', JSON.stringify(mode));
  }, [mode]);

  useEffect(() => {
    window.localStorage.setItem('xq_diff', JSON.stringify(difficulty.id));
  }, [difficulty]);

  useEffect(() => {
    window.localStorage.setItem('xq_coords', JSON.stringify(showCoords));
  }, [showCoords]);

  useEffect(() => {
    window.localStorage.setItem('xq_pv_arrow', JSON.stringify(showPvArrow));
  }, [showPvArrow]);

  useEffect(() => {
    window.localStorage.setItem('xq_engine_target', JSON.stringify(engineTarget));
  }, [engineTarget]);

  useEffect(() => {
    window.localStorage.setItem('xq_theme', JSON.stringify(themeMode));
    const apply = () => {
      const resolved =
        themeMode === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : themeMode;
      document.documentElement.setAttribute('data-theme', resolved);
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [themeMode]);

  // Initial load from Rust backend (or browser preview fallback)
  useEffect(() => {
    let active = true;
    void (async () => {
      const [snap, status] = await Promise.all([
        engineClient.getSnapshot(),
        engineClient.getEngineStatus(),
      ]);
      if (!active) return;
      setSnapshot(snap);
      setLocalStatus(status);
    })();
    return () => {
      active = false;
    };
  }, []);

  const stopSearch = useCallback(async () => {
    searchGenerationRef.current++;
    await engineClient.cancelSearch();
    setAiThinking(false);
  }, []);

  const runSearch = useCallback(
    async (snap: BoardSnapshot, autoPlayBest: boolean) => {
      if (snap.status.type !== 'ongoing') return;
      const gen = ++searchGenerationRef.current;
      setAiThinking(true);

      try {
        const result = await engineClient.search(
          {
            fen: snap.fen,
            historyHashes: [],
            depth: difficulty.depth,
            timeMs: difficulty.timeMs,
            multipv: 1,
            useBook: mode === 'vsAi',
            randomMoveChance: mode === 'vsAi' ? difficulty.randomMoveChance : 0,
            bookRandomChance: mode === 'vsAi' ? difficulty.bookRandomChance : 0,
            threads: null,
          },
          engineTarget,
          remoteSi.url,
          (info) => {
            if (searchGenerationRef.current !== gen) return;
            setSearchInfo(info);
          }
        );

        if (searchGenerationRef.current !== gen) return;
        setSearchInfo(result);
        setAiThinking(false);

        if (autoPlayBest && result.bestMove) {
          const prevCap =
            snap.board[result.bestMove.toRow]?.[result.bestMove.toCol] !== null;
          const next = await engineClient.playMove(
            result.bestMove.fromRow,
            result.bestMove.fromCol,
            result.bestMove.toRow,
            result.bestMove.toCol,
            result.wdl,
            result.scoreCp
          );
          if (searchGenerationRef.current !== gen) return;
          setSnapshot(next);
          setReviewPly(null);

          if (next.status.type !== 'ongoing') {
            soundEngine.playGameOver();
          } else if (next.inCheck) {
            soundEngine.playCheck();
            setCheckBannerKey((k) => k + 1);
          } else if (prevCap) {
            soundEngine.playCapture();
          } else {
            soundEngine.playMove();
          }
        }
      } catch (err) {
        if (searchGenerationRef.current !== gen) return;
        setAiThinking(false);
        const message = err instanceof Error ? err.message : String(err);
        showToast(message);
        if (engineTarget === 'remoteSi') {
          setEngineTarget('local');
          showToast('远程 SI 不可用，已自动切回本地 NNUE 引擎');
        }
      }
    },
    [difficulty, engineTarget, mode, remoteSi.url, showToast]
  );

  const handleNewGame = useCallback(
    async (overrideSide?: Side, overrideMode?: GameMode) => {
      await stopSearch();
      const targetMode = overrideMode ?? mode;
      const targetSide = overrideSide ?? playerSide;
      const next = await engineClient.newGame();
      setSnapshot(next);
      setSearchInfo(null);
      setReviewPly(null);
      setFlipped(targetMode === 'vsAi' && targetSide === 'black');

      if (targetMode === 'vsAi' && targetSide === 'black') {
        void runSearch(next, true);
      }
    },
    [mode, playerSide, runSearch, stopSearch]
  );

  const handleUndo = useCallback(async () => {
    if (!snapshot || !snapshot.canUndo || aiThinking) return;
    await stopSearch();
    const plies = mode === 'vsAi' && snapshot.history.length >= 2 ? 2 : 1;
    const next = await engineClient.undoMove(plies);
    setSnapshot(next);
    setReviewPly(null);
    setSearchInfo(null);
    soundEngine.playSelect();
  }, [aiThinking, mode, snapshot, stopSearch]);

  const handlePlayerMove = useCallback(
    async (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
      if (!snapshot || reviewPly !== null || aiThinking) return;
      const isCapture = snapshot.board[toRow]?.[toCol] !== null;

      try {
        const next = await engineClient.playMove(fromRow, fromCol, toRow, toCol);
        setSnapshot(next);
        setReviewPly(null);

        if (next.status.type !== 'ongoing') {
          soundEngine.playGameOver();
        } else if (next.inCheck) {
          soundEngine.playCheck();
          setCheckBannerKey((k) => k + 1);
        } else if (isCapture) {
          soundEngine.playCapture();
        } else {
          soundEngine.playMove();
        }

        if (mode === 'vsAi' && next.status.type === 'ongoing' && next.turn !== playerSide) {
          void runSearch(next, true);
        } else if (mode === 'analysis' && next.status.type === 'ongoing') {
          void runSearch(next, false);
        }
      } catch (e) {
        showToast(e instanceof Error ? e.message : '走法无效');
      }
    },
    [aiThinking, mode, playerSide, reviewPly, runSearch, showToast, snapshot]
  );

  const handleLoadFen = useCallback(
    async (fen: string) => {
      await stopSearch();
      const next = await engineClient.loadFen(fen);
      setSnapshot(next);
      setReviewPly(null);
      setSearchInfo(null);
      showToast('已载入自定义 FEN 局面');
    },
    [showToast, stopSearch]
  );

  const handleTestRemote = useCallback(async (url: string) => {
    window.localStorage.setItem('xq_remote_url', JSON.stringify(url));
    const res = await engineClient.pingRemoteSi(url);
    setRemoteSi(res);
    if (res.connected) {
      setEngineTarget('remoteSi');
    }
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeMode((prev) =>
      prev === 'light' ? 'dark' : prev === 'dark' ? 'system' : 'light'
    );
  }, []);

  // Desktop keyboard shortcuts & Tauri native menu actions
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        void handleUndo();
      } else if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleNewGame();
      } else if (!mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowLeft' && snapshot && snapshot.history.length > 0) {
        e.preventDefault();
        const cur = reviewPly ?? snapshot.history.length;
        setReviewPly(Math.max(0, cur - 1));
      } else if (e.key === 'ArrowRight' && snapshot && reviewPly !== null) {
        e.preventDefault();
        const next = reviewPly + 1;
        setReviewPly(next >= snapshot.history.length ? null : next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewGame, handleUndo, reviewPly, snapshot]);

  useEffect(() => {
    let unsub: (() => void) | null = null;
    void engineClient
      .subscribeMenuActions((action) => {
        if (action === 'menu_new_game') void handleNewGame();
        else if (action === 'menu_undo') void handleUndo();
        else if (action === 'menu_flip_board') setFlipped((f) => !f);
        else if (action === 'menu_toggle_theme') cycleTheme();
        else if (action === 'menu_copy_fen' && snapshot) {
          void navigator.clipboard.writeText(snapshot.fen);
          showToast('已复制当前局面 FEN');
        }
      })
      .then((fn) => {
        unsub = fn;
      });
    return () => {
      unsub?.();
    };
  }, [cycleTheme, handleNewGame, handleUndo, showToast, snapshot]);

  // Compute displayed board (live snapshot vs historical review ply)
  const displayView = useMemo(() => {
    if (!snapshot) return null;
    if (reviewPly === null) {
      return {
        board: snapshot.board,
        turn: snapshot.turn,
        lastMove: snapshot.lastMove,
        inCheck: snapshot.inCheck,
        isReviewing: false,
      };
    }
    const targetFen =
      reviewPly === 0 ? INITIAL_FEN : snapshot.history[reviewPly - 1]?.fenAfter ?? INITIAL_FEN;
    const parsed = parseFenBoard(targetFen);
    return {
      board: parsed.board,
      turn: parsed.turn,
      lastMove: reviewPly === 0 ? null : snapshot.history[reviewPly - 1]?.mv ?? null,
      inCheck: false,
      isReviewing: true,
    };
  }, [reviewPly, snapshot]);

  // Captured pieces summary per side
  const capturedSummary = useMemo(() => {
    const redCaptured: string[] = [];
    const blackCaptured: string[] = [];
    if (!snapshot) return { redCaptured, blackCaptured };
    for (const h of snapshot.history) {
      if (!h.captured) continue;
      const glyph = PIECE_GLYPHS[h.captured.side][h.captured.pieceType];
      if (h.side === 'red') redCaptured.push(glyph);
      else blackCaptured.push(glyph);
    }
    return { redCaptured, blackCaptured };
  }, [snapshot]);

  const pvArrowMove = useMemo(() => {
    if (!snapshot || !searchInfo || !showPvArrow || reviewPly !== null) return null;
    const candidate =
      searchInfo.pv.length > 0 ? iccsToMoveDto(searchInfo.pv[0]) : searchInfo.bestMove;
    if (!candidate) return null;
    const isCurrentlyLegal = snapshot.legalMoves.some((m) => m.iccs === candidate.iccs);
    return isCurrentlyLegal ? candidate : null;
  }, [reviewPly, searchInfo, showPvArrow, snapshot]);

  if (!snapshot || !displayView) {
    return (
      <div className="flex h-full items-center justify-center text-sm" style={{ color: 'var(--text-secondary)' }}>
        正在初始化象棋内核...
      </div>
    );
  }

  const interactive =
    !displayView.isReviewing &&
    !aiThinking &&
    snapshot.status.type === 'ongoing' &&
    (mode !== 'vsAi' || snapshot.turn === playerSide);

  const topSide: Side = flipped ? 'red' : 'black';
  const botSide: Side = flipped ? 'black' : 'red';

  const sideTitle = (s: Side) => {
    if (mode === 'vsAi') {
      if (s === playerSide) return s === 'red' ? '我方 · 红方' : '我方 · 黑方';
      return engineTarget === 'remoteSi'
        ? `Xiangqi SI · ${s === 'red' ? '红方' : '黑方'}`
        : `本地 AI (${difficulty.label}) · ${s === 'red' ? '红方' : '黑方'}`;
    }
    if (mode === 'analysis') return s === 'red' ? '红方（自由推演）' : '黑方（自由推演）';
    return s === 'red' ? '红方' : '黑方';
  };

  const isSideThinking = (s: Side) =>
    aiThinking && snapshot.turn === s && (mode === 'vsAi' || mode === 'analysis');

  const wdl = searchInfo?.wdl ?? { redWin: 0.35, draw: 0.3, blackWin: 0.35 };

  const statusMessage =
    snapshot.status.type === 'redWin'
      ? `红方胜 · ${snapshot.status.reason}`
      : snapshot.status.type === 'blackWin'
      ? `黑方胜 · ${snapshot.status.reason}`
      : snapshot.status.type === 'draw'
      ? `和棋 · ${snapshot.status.reason}`
      : null;

  return (
    <div className="safe-top safe-bottom flex h-full flex-col overflow-hidden">
      {/* Top Native Header Bar */}
      <header
        className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 sm:px-5"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div
            className="font-serif-xiangqi flex h-8 w-8 items-center justify-center rounded-lg text-base font-bold text-white shadow-xs"
            style={{ background: 'var(--accent-red)' }}
          >
            帅
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-semibold leading-tight tracking-tight">
              中国象棋
            </h1>
            <p className="text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }}>
              Xiangqi Studio
            </p>
          </div>
        </div>

        {/* Mode Segmented Switcher */}
        <nav
          aria-label="对弈模式"
          className="flex items-center gap-0.5 rounded-xl p-1"
          style={{ background: 'var(--bg-subtle)' }}
        >
          {(
            [
              ['vsAi', '人机'],
              ['vsHuman', '双人'],
              ['analysis', '分析'],
            ] as [GameMode, string][]
          ).map(([m, label]) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  if (m !== mode) {
                    setMode(m);
                    void handleNewGame(playerSide, m);
                  }
                }}
                className="rounded-lg px-3 py-1 text-xs font-medium transition-all"
                style={{
                  background: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {/* Native Toolbar Utilities */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setEngineModalOpen(true)}
            className="hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 sm:flex dark:hover:bg-white/5"
            style={{ borderColor: 'var(--border-strong)' }}
            title="引擎与 4×3080 远程连接"
          >
            {engineTarget === 'remoteSi' ? (
              <Wifi
                className="h-3.5 w-3.5"
                style={{ color: remoteSi.connected ? '#1d8f72' : 'var(--accent-red)' }}
              />
            ) : (
              <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--accent-gold)' }} />
            )}
            <span>{engineTarget === 'remoteSi' ? '远程 SI' : '本地 NNUE'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPvArrow((v) => !v)}
            className="hidden rounded-lg p-1.5 transition-colors hover:bg-black/5 sm:inline-flex dark:hover:bg-white/5"
            style={{ color: showPvArrow ? '#1d8f72' : 'var(--text-muted)' }}
            title={showPvArrow ? '隐藏 AI 建议箭头' : '显示 AI 建议箭头'}
          >
            <Eye className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            title="翻转棋盘 (F)"
          >
            <ArrowUpDown className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setFenModalOpen(true)}
            className="hidden rounded-lg p-1.5 transition-colors hover:bg-black/5 sm:inline-flex dark:hover:bg-white/5"
            title="FEN 导入/导出"
          >
            <FileCode2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            title={soundEnabled ? '关闭音效' : '开启落子音效'}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            title={`主题：${themeMode === 'system' ? '跟随系统' : themeMode === 'light' ? '宣纸浅色' : '墨韵深色'}`}
          >
            {themeMode === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="mx-auto flex min-h-0 w-full max-w-[1320px] flex-1 flex-col gap-3 overflow-hidden p-2.5 sm:p-4 lg:flex-row lg:gap-5 lg:p-5">
        {/* Left / Center Stage: Eval Bar + Board + Player Strips */}
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
          {/* Mobile Horizontal WDL Bar */}
          <div className="w-full max-w-[560px] lg:hidden">
            <WdlBar
              wdl={wdl}
              scoreCp={searchInfo?.scoreCp ?? null}
              mateIn={searchInfo?.mateIn ?? null}
              flipped={flipped}
              orientation="horizontal"
            />
          </div>

          <div className="flex min-h-0 w-full flex-1 items-center justify-center gap-3">
            {/* Desktop Vertical WDL Evaluation Bar */}
            <div className="hidden h-full max-h-[680px] lg:flex">
              <WdlBar
                wdl={wdl}
                scoreCp={searchInfo?.scoreCp ?? null}
                mateIn={searchInfo?.mateIn ?? null}
                flipped={flipped}
                orientation="vertical"
              />
            </div>

            {/* Board Column with Top/Bottom Player Strips */}
            <div className="flex h-full min-h-0 w-full max-w-[680px] flex-col gap-2">
              {/* Top Player Strip */}
              <div className="flex shrink-0 items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      background: topSide === 'red' ? 'var(--accent-red)' : 'var(--accent-black)',
                      boxShadow:
                        snapshot.turn === topSide && snapshot.status.type === 'ongoing'
                          ? `0 0 0 3px ${
                              topSide === 'red' ? 'var(--accent-red-soft)' : 'var(--bg-subtle)'
                            }`
                          : 'none',
                    }}
                  />
                  <span className="text-xs font-semibold">{sideTitle(topSide)}</span>
                  {isSideThinking(topSide) && (
                    <span className="relative inline-flex h-1.5 w-16 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                      <span
                        className="animate-thinking-sweep absolute inset-y-0 left-0 w-7 rounded-full"
                        style={{ background: 'var(--accent-gold)' }}
                      />
                    </span>
                  )}
                </div>
                <div className="font-serif-xiangqi flex max-w-[45%] flex-wrap justify-end gap-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {(topSide === 'red'
                    ? capturedSummary.redCaptured
                    : capturedSummary.blackCaptured
                  ).slice(-8).map((g, i) => (
                    <span key={i}>{g}</span>
                  ))}
                </div>
              </div>

              {/* Vector SVG Chessboard (flex-1 min-h-0 guarantees zero overflow on any screen ratio) */}
              <div className="relative min-h-0 flex-1">
                <ChessBoard
                  board={displayView.board}
                  turn={displayView.turn}
                  flipped={flipped}
                  interactive={interactive}
                  inCheck={displayView.inCheck}
                  lastMove={displayView.lastMove}
                  legalMoves={snapshot.legalMoves}
                  pvMove={pvArrowMove}
                  showCoordinates={showCoords}
                  showPvArrow={showPvArrow}
                  checkBannerKey={checkBannerKey}
                  onSelectPiece={() => soundEngine.playSelect()}
                  onMove={(fr, fc, tr, tc) => void handlePlayerMove(fr, fc, tr, tc)}
                />

                {/* Non-blocking Review Mode Pill */}
                {displayView.isReviewing && (
                  <div className="pointer-events-auto absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium shadow-lg backdrop-blur-md"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                    }}
                  >
                    <span style={{ color: 'var(--accent-gold)' }}>
                      复盘第 {reviewPly} 着
                    </span>
                    <button
                      type="button"
                      onClick={() => setReviewPly(null)}
                      className="font-semibold underline underline-offset-2"
                    >
                      返回对局
                    </button>
                  </div>
                )}

                {/* Calm Game-Over Banner (keeps board visible underneath) */}
                {statusMessage && !displayView.isReviewing && (
                  <div
                    className="surface-panel absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-2.5 shadow-xl"
                    style={{ borderColor: 'var(--accent-gold)' }}
                  >
                    <span className="font-serif-xiangqi text-sm font-bold" style={{ color: 'var(--accent-red)' }}>
                      {statusMessage}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleNewGame()}
                      className="rounded-lg px-3 py-1 text-xs font-semibold text-white"
                      style={{ background: 'var(--accent-red)' }}
                    >
                      再来一局
                    </button>
                  </div>
                )}
              </div>

              {/* Bottom Player Strip */}
              <div className="flex shrink-0 items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      background: botSide === 'red' ? 'var(--accent-red)' : 'var(--accent-black)',
                      boxShadow:
                        snapshot.turn === botSide && snapshot.status.type === 'ongoing'
                          ? `0 0 0 3px ${
                              botSide === 'red' ? 'var(--accent-red-soft)' : 'var(--bg-subtle)'
                            }`
                          : 'none',
                    }}
                  />
                  <span className="text-xs font-semibold">{sideTitle(botSide)}</span>
                  {isSideThinking(botSide) && (
                    <span className="relative inline-flex h-1.5 w-16 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                      <span
                        className="animate-thinking-sweep absolute inset-y-0 left-0 w-7 rounded-full"
                        style={{ background: 'var(--accent-gold)' }}
                      />
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCoords((v) => !v)}
                  className="text-[11px] transition-colors hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showCoords ? '隐藏坐标' : '显示坐标'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right Inspector Sidebar (Desktop) */}
        <div className="hidden h-full w-[352px] shrink-0 lg:block xl:w-[376px]">
          <InspectorPanel
            mode={mode}
            playerSide={playerSide}
            difficulty={difficulty}
            engineTarget={engineTarget}
            remoteSi={remoteSi}
            aiThinking={aiThinking}
            searchInfo={searchInfo}
            history={snapshot.history}
            reviewPly={reviewPly}
            canUndo={snapshot.canUndo}
            onDifficultyChange={setDifficulty}
            onPlayerSideChange={(s) => {
              setPlayerSide(s);
              void handleNewGame(s, mode);
            }}
            onReviewPlyChange={setReviewPly}
            onTriggerAnalyze={() => void runSearch(snapshot, false)}
            onStopSearch={() => void stopSearch()}
            onUndo={() => void handleUndo()}
            onNewGame={() => void handleNewGame()}
            onOpenEngineModal={() => setEngineModalOpen(true)}
          />
        </div>
      </main>

      {/* Mobile Native Bottom Action Bar */}
      <footer
        className="grid shrink-0 grid-cols-5 border-t px-2 py-1.5 lg:hidden"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <button
          type="button"
          onClick={() => void handleNewGame()}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px]"
          style={{ color: 'var(--accent-red)' }}
        >
          <Sparkles className="h-4 w-4" />
          <span>新局</span>
        </button>

        <button
          type="button"
          disabled={!snapshot.canUndo || aiThinking}
          onClick={() => void handleUndo()}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] disabled:opacity-35"
          style={{ color: 'var(--text-secondary)' }}
        >
          <RotateCcw className="h-4 w-4" />
          <span>悔棋</span>
        </button>

        <button
          type="button"
          onClick={() => void runSearch(snapshot, false)}
          disabled={aiThinking}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] disabled:opacity-35"
          style={{ color: 'var(--accent-gold)' }}
        >
          <Eye className="h-4 w-4" />
          <span>提示</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <BookOpen className="h-4 w-4" />
          <span>棋谱</span>
        </button>

        <button
          type="button"
          onClick={() => setEngineModalOpen(true)}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Cpu className="h-4 w-4" />
          <span>引擎</span>
        </button>
      </footer>

      {/* Mobile Slide-Up Sheet for Move History & Difficulty */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/45 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="flex h-[78vh] w-full flex-col rounded-t-3xl p-3"
            style={{ background: 'var(--bg-app)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-sm font-semibold">棋谱与引擎分析</span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="rounded-lg p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <InspectorPanel
                mode={mode}
                playerSide={playerSide}
                difficulty={difficulty}
                engineTarget={engineTarget}
                remoteSi={remoteSi}
                aiThinking={aiThinking}
                searchInfo={searchInfo}
                history={snapshot.history}
                reviewPly={reviewPly}
                canUndo={snapshot.canUndo}
                onDifficultyChange={setDifficulty}
                onPlayerSideChange={(s) => {
                  setPlayerSide(s);
                  void handleNewGame(s, mode);
                }}
                onReviewPlyChange={setReviewPly}
                onTriggerAnalyze={() => {
                  setMobileSheetOpen(false);
                  void runSearch(snapshot, false);
                }}
                onStopSearch={() => void stopSearch()}
                onUndo={() => void handleUndo()}
                onNewGame={() => {
                  setMobileSheetOpen(false);
                  void handleNewGame();
                }}
                onOpenEngineModal={() => {
                  setMobileSheetOpen(false);
                  setEngineModalOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <EngineModal
        open={engineModalOpen}
        engineTarget={engineTarget}
        localStatus={localStatus}
        remoteSi={remoteSi}
        isTauri={isTauri}
        onClose={() => setEngineModalOpen(false)}
        onSelectTarget={(t) => {
          setEngineTarget(t);
          showToast(t === 'local' ? '已切换至本地 NNUE 引擎' : '已切换至远程 4×3080 SI');
        }}
        onTestRemote={handleTestRemote}
      />

      <FenModal
        open={fenModalOpen}
        currentFen={snapshot.fen}
        onClose={() => setFenModalOpen(false)}
        onLoadFen={handleLoadFen}
      />

      {/* Subtle Floating Toast */}
      {toast && (
        <div
          className="fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-full border px-4 py-1.5 text-xs font-medium shadow-lg lg:bottom-6"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
