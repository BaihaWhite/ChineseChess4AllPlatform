import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Clock,
  FileCode2,
  Flag,
  Lock,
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
  ChatMessage,
  GameMode,
  LanMatchInfo,
  LanStateSnapshot,
  PIECE_GLYPHS,
  Side,
  SidePreference,
  StudyPreset,
  TIME_PRESETS,
  ThemeMode,
  TimeControl,
} from './types/protocol';
import { isTauriRuntime, studioClient } from './services/engineClient';
import { INITIAL_FEN, parseFenBoard } from './services/browserFallback';
import { soundEngine } from './services/sound';
import { ChessBoard } from './components/ChessBoard';
import { LanLobby } from './components/LanLobby';
import { SidePanel } from './components/SidePanel';
import {
  AiLockedModal,
  FenPgnModal,
  LanPromptModal,
  LanPromptState,
} from './components/Modals';

function getStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSecs = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  if (clamped < 20_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [mode, setMode] = useState<GameMode>(() => getStored<GameMode>('xq_v2_mode', 'vsHuman'));
  const [flipped, setFlipped] = useState(false);
  const [faceToFacePieces, setFaceToFacePieces] = useState<boolean>(() =>
    getStored('xq_v2_face2face', false)
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStored('xq_theme', 'system'));
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getStored('xq_sound', true));
  const [showCoords, setShowCoords] = useState<boolean>(() => getStored('xq_coords', true));

  // Dual Chess Clocks
  const [timeControl, setTimeControl] = useState<TimeControl>(() =>
    getStored('xq_v2_clock', TIME_PRESETS[2].control)
  );
  const [redMs, setRedMs] = useState<number>(timeControl.initialSecs * 1000);
  const [blackMs, setBlackMs] = useState<number>(timeControl.initialSecs * 1000);
  const [clockPaused, setClockPaused] = useState(false);

  // LAN Multiplayer State
  const [nickname, setNickname] = useState<string>(() =>
    getStored('xq_v2_nickname', `棋友${Math.floor(100 + Math.random() * 900)}`)
  );
  const [lanSidePref, setLanSidePref] = useState<SidePreference>('random');
  const [lanState, setLanState] = useState<LanStateSnapshot>({
    running: false,
    peerId: '',
    nickname,
    localIp: '127.0.0.1',
    tcpPort: 0,
    peers: [],
    activeMatch: null,
    pendingOutgoingTo: null,
    pendingIncoming: null,
  });
  const [lanMatch, setLanMatch] = useState<LanMatchInfo | null>(null);
  const [lanPrompt, setLanPrompt] = useState<LanPromptState | null>(null);
  const [pendingLanAction, setPendingLanAction] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Replay, Modals & Feedback
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [checkBannerKey, setCheckBannerKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [aiLockedOpen, setAiLockedOpen] = useState(false);
  const [fenPgnOpen, setFenPgnOpen] = useState(false);
  const [pgnCache, setPgnCache] = useState('');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const isTauri = useMemo(() => isTauriRuntime(), []);
  const lanMatchRef = useRef<LanMatchInfo | null>(null);
  lanMatchRef.current = lanMatch;
  const snapshotRef = useRef<BoardSnapshot | null>(null);
  snapshotRef.current = snapshot;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const resetClocks = useCallback((tc: TimeControl) => {
    setRedMs(tc.initialSecs * 1000);
    setBlackMs(tc.initialSecs * 1000);
    setClockPaused(false);
  }, []);

  // Persist user preferences & resolve theme
  useEffect(() => {
    soundEngine.enabled = soundEnabled;
    window.localStorage.setItem('xq_sound', JSON.stringify(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    window.localStorage.setItem('xq_v2_mode', JSON.stringify(mode));
  }, [mode]);

  useEffect(() => {
    window.localStorage.setItem('xq_v2_face2face', JSON.stringify(faceToFacePieces));
  }, [faceToFacePieces]);

  useEffect(() => {
    window.localStorage.setItem('xq_coords', JSON.stringify(showCoords));
  }, [showCoords]);

  useEffect(() => {
    window.localStorage.setItem('xq_v2_clock', JSON.stringify(timeControl));
  }, [timeControl]);

  useEffect(() => {
    window.localStorage.setItem('xq_v2_nickname', JSON.stringify(nickname));
  }, [nickname]);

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

  // Initial board load
  useEffect(() => {
    let active = true;
    void studioClient.getSnapshot().then((snap) => {
      if (active) setSnapshot(snap);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-start LAN discovery whenever user visits LAN tab (and keep running while in LAN match)
  useEffect(() => {
    if (mode !== 'lan') return;
    let mounted = true;
    void studioClient
      .lanStart(nickname)
      .then((st) => {
        if (mounted) {
          setLanState(st);
          if (st.activeMatch) setLanMatch(st.activeMatch);
        }
      })
      .catch((e) => showToast(e instanceof Error ? e.message : String(e)));
    return () => {
      mounted = false;
    };
  }, [mode, nickname, showToast]);

  // Subscribe to real-time LAN events pushed by Rust `xiangqi-net` (or BroadcastChannel preview)
  useEffect(() => {
    let unsub: (() => void) | null = null;

    void studioClient
      .subscribeLanEvents((ev) => {
        switch (ev.event) {
          case 'peersUpdated':
            setLanState((prev) => ({ ...prev, peers: ev.peers }));
            break;

          case 'inviteReceived':
            setLanState((prev) => ({ ...prev, pendingIncoming: ev.invite }));
            setLanPrompt({ kind: 'invite', invite: ev.invite });
            soundEngine.playCheck();
            break;

          case 'inviteRejected':
            setLanState((prev) => ({ ...prev, pendingOutgoingTo: null }));
            showToast(`${ev.byName}：${ev.reason}`);
            break;

          case 'matchStarted': {
            const info = ev.matchInfo;
            setLanMatch(info);
            setLanState((prev) => ({
              ...prev,
              activeMatch: info,
              pendingOutgoingTo: null,
              pendingIncoming: null,
            }));
            setMode('lan');
            setFlipped(info.mySide === 'black');
            setFaceToFacePieces(false);
            setTimeControl(info.timeControl);
            resetClocks(info.timeControl);
            setChatMessages([]);
            setPendingLanAction(null);
            setReviewPly(null);
            void studioClient.newGame().then((snap) => setSnapshot(snap));
            soundEngine.playMove();
            showToast(
              `联机对局开始！你执${info.mySide === 'red' ? '红先行' : '黑后行'}，对手：${info.opponentName}`
            );
            break;
          }

          case 'opponentMove': {
            const prevSnap = snapshotRef.current;
            const isCapture =
              prevSnap?.board[ev.toRow]?.[ev.toCol] !== null;
            void studioClient
              .playMove(ev.fromRow, ev.fromCol, ev.toRow, ev.toCol)
              .then((next) => {
                setSnapshot(next);
                setReviewPly(null);
                if (ev.remainingMs !== null) {
                  const oppSide = lanMatchRef.current?.mySide === 'red' ? 'black' : 'red';
                  if (oppSide === 'red') setRedMs(ev.remainingMs);
                  else setBlackMs(ev.remainingMs);
                }
                if (next.status.type !== 'ongoing') soundEngine.playGameOver();
                else if (next.inCheck) {
                  soundEngine.playCheck();
                  setCheckBannerKey((k) => k + 1);
                } else if (isCapture) soundEngine.playCapture();
                else soundEngine.playMove();
              })
              .catch(() => showToast('收到对手走法同步异常'));
            break;
          }

          case 'undoRequested':
            setLanPrompt({ kind: 'undo', byName: ev.byName });
            soundEngine.playSelect();
            break;

          case 'undoResolved':
            setPendingLanAction(null);
            if (ev.accepted) {
              void studioClient.undoMove(1).then((next) => {
                setSnapshot(next);
                setReviewPly(null);
              });
              showToast('对方同意了你的悔棋请求');
            } else {
              showToast('对方拒绝了悔棋请求');
            }
            break;

          case 'drawOffered':
            setLanPrompt({ kind: 'draw', byName: ev.byName });
            soundEngine.playSelect();
            break;

          case 'drawResolved':
            setPendingLanAction(null);
            if (ev.accepted) {
              void studioClient.agreeDraw('双方联机协议和棋').then((next) => {
                setSnapshot(next);
                soundEngine.playGameOver();
              });
              showToast('对方同意和棋，本局握手言和');
            } else {
              showToast('对方婉拒了和棋提议');
            }
            break;

          case 'opponentResigned': {
            const oppSide: Side = lanMatchRef.current?.mySide === 'red' ? 'black' : 'red';
            void studioClient
              .resignGame(oppSide, `${ev.byName} 认输`)
              .then((next) => {
                setSnapshot(next);
                soundEngine.playGameOver();
              });
            showToast(`${ev.byName} 已认输，你获胜！`);
            break;
          }

          case 'rematchRequested':
            setLanPrompt({ kind: 'rematch', byName: ev.byName });
            soundEngine.playSelect();
            break;

          case 'rematchResolved':
            setPendingLanAction(null);
            if (ev.accepted && ev.newMySide && lanMatchRef.current) {
              const updated: LanMatchInfo = {
                ...lanMatchRef.current,
                mySide: ev.newMySide,
              };
              setLanMatch(updated);
              setFlipped(updated.mySide === 'black');
              resetClocks(updated.timeControl);
              setReviewPly(null);
              void studioClient.newGame().then((next) => setSnapshot(next));
              showToast(`再来一局！本局你执${updated.mySide === 'red' ? '红先行' : '黑后行'}`);
            } else {
              showToast('对方婉拒了再来一局');
            }
            break;

          case 'chatReceived':
            setChatMessages((prev) => [
              ...prev.slice(-24),
              {
                id: `${ev.timestampMs}_${Math.random()}`,
                fromName: ev.fromName,
                isMine: false,
                text: ev.text,
                timestampMs: ev.timestampMs,
              },
            ]);
            showToast(`${ev.fromName}：${ev.text}`);
            break;

          case 'peerDisconnected':
            setLanMatch(null);
            setPendingLanAction(null);
            setLanPrompt(null);
            setLanState((prev) => ({ ...prev, activeMatch: null }));
            showToast(ev.reason);
            break;

          case 'error':
            showToast(ev.message);
            break;
        }
      })
      .then((fn) => {
        unsub = fn;
      });

    return () => {
      unsub?.();
    };
  }, [resetClocks, showToast]);

  // Real-time Chess Clock Ticker (runs for vsHuman & active LAN match when clock > 0)
  const activeTimeControl = mode === 'lan' && lanMatch ? lanMatch.timeControl : timeControl;
  const clockActive =
    activeTimeControl.initialSecs > 0 &&
    !clockPaused &&
    snapshot !== null &&
    snapshot.status.type === 'ongoing' &&
    snapshot.history.length > 0 &&
    (mode === 'vsHuman' || (mode === 'lan' && lanMatch !== null));

  useEffect(() => {
    if (!clockActive || !snapshot) return;
    const activeTurn = snapshot.turn;
    const timer = window.setInterval(() => {
      if (activeTurn === 'red') {
        setRedMs((prev) => {
          const next = Math.max(0, prev - 100);
          if (next === 0 && prev > 0) {
            void studioClient.timeoutLoss('red').then((s) => {
              setSnapshot(s);
              soundEngine.playGameOver();
            });
          }
          return next;
        });
      } else {
        setBlackMs((prev) => {
          const next = Math.max(0, prev - 100);
          if (next === 0 && prev > 0) {
            void studioClient.timeoutLoss('black').then((s) => {
              setSnapshot(s);
              soundEngine.playGameOver();
            });
          }
          return next;
        });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [clockActive, snapshot]);

  // Core Actions
  const handleNewGame = useCallback(async () => {
    if (mode === 'lan' && lanMatch) return;
    const next = await studioClient.newGame();
    setSnapshot(next);
    setReviewPly(null);
    resetClocks(timeControl);
    soundEngine.playSelect();
  }, [lanMatch, mode, resetClocks, timeControl]);

  const handleUndo = useCallback(async () => {
    if (!snapshot || !snapshot.canUndo) return;
    if (mode === 'lan' && lanMatch) {
      if (pendingLanAction) return;
      try {
        await studioClient.lanRequestUndo();
        setPendingLanAction('已发送悔棋请求，等待对手确认...');
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    const next = await studioClient.undoMove(1);
    setSnapshot(next);
    setReviewPly(null);
    soundEngine.playSelect();
  }, [lanMatch, mode, pendingLanAction, showToast, snapshot]);

  const handleOfferDraw = useCallback(async () => {
    if (!snapshot || snapshot.status.type !== 'ongoing') return;
    if (mode === 'lan' && lanMatch) {
      if (pendingLanAction) return;
      await studioClient.lanOfferDraw();
      setPendingLanAction('已向对手提议和棋，等待回应...');
      return;
    }
    const next = await studioClient.agreeDraw('双方协议和棋');
    setSnapshot(next);
    soundEngine.playGameOver();
  }, [lanMatch, mode, pendingLanAction, snapshot]);

  const handleResign = useCallback(async () => {
    if (!snapshot || snapshot.status.type !== 'ongoing') return;
    if (mode === 'lan' && lanMatch) {
      await studioClient.lanResign();
      const next = await studioClient.resignGame(lanMatch.mySide, '我方认输');
      setSnapshot(next);
      soundEngine.playGameOver();
      return;
    }
    const next = await studioClient.resignGame(snapshot.turn);
    setSnapshot(next);
    soundEngine.playGameOver();
  }, [lanMatch, mode, snapshot]);

  const handleMove = useCallback(
    async (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
      if (!snapshot || reviewPly !== null) return;
      const isCapture = snapshot.board[toRow]?.[toCol] !== null;
      const moverSide = snapshot.turn;

      try {
        const next = await studioClient.playMove(fromRow, fromCol, toRow, toCol);
        setSnapshot(next);
        setReviewPly(null);

        // Apply Fischer clock increment
        let updatedRemMs: number | null = null;
        if (activeTimeControl.initialSecs > 0) {
          const inc = activeTimeControl.incrementSecs * 1000;
          if (moverSide === 'red') {
            updatedRemMs = redMs + inc;
            setRedMs(updatedRemMs);
          } else {
            updatedRemMs = blackMs + inc;
            setBlackMs(updatedRemMs);
          }
        }

        if (mode === 'lan' && lanMatch) {
          await studioClient.lanSendMove(
            fromRow,
            fromCol,
            toRow,
            toCol,
            next.history.length,
            updatedRemMs
          );
        }

        if (next.status.type !== 'ongoing') soundEngine.playGameOver();
        else if (next.inCheck) {
          soundEngine.playCheck();
          setCheckBannerKey((k) => k + 1);
        } else if (isCapture) soundEngine.playCapture();
        else soundEngine.playMove();
      } catch (e) {
        showToast(e instanceof Error ? e.message : '非法走法');
      }
    },
    [activeTimeControl, blackMs, lanMatch, mode, redMs, reviewPly, showToast, snapshot]
  );

  const handleLanPromptRespond = useCallback(
    async (accepted: boolean) => {
      const current = lanPrompt;
      setLanPrompt(null);
      if (!current) return;

      try {
        if (current.kind === 'invite') {
          await studioClient.lanRespondInvite(accepted);
          setLanState((prev) => ({ ...prev, pendingIncoming: null }));
        } else if (current.kind === 'undo') {
          await studioClient.lanRespondUndo(accepted);
          if (accepted) {
            const next = await studioClient.undoMove(1);
            setSnapshot(next);
            setReviewPly(null);
          }
        } else if (current.kind === 'draw') {
          await studioClient.lanRespondDraw(accepted);
          if (accepted) {
            const next = await studioClient.agreeDraw('双方联机协议和棋');
            setSnapshot(next);
            soundEngine.playGameOver();
          }
        } else if (current.kind === 'rematch') {
          const newSide = await studioClient.lanRespondRematch(accepted);
          if (accepted && newSide && lanMatch) {
            const updated: LanMatchInfo = { ...lanMatch, mySide: newSide };
            setLanMatch(updated);
            setFlipped(updated.mySide === 'black');
            resetClocks(updated.timeControl);
            setReviewPly(null);
            const next = await studioClient.newGame();
            setSnapshot(next);
            showToast(`再来一局！本局你执${updated.mySide === 'red' ? '红先行' : '黑后行'}`);
          }
        }
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e));
      }
    },
    [lanMatch, lanPrompt, resetClocks, showToast]
  );

  const computePgnNames = useCallback(() => {
    if (mode === 'lan' && lanMatch) {
      return lanMatch.mySide === 'red'
        ? { red: nickname, black: lanMatch.opponentName, event: 'Xiangqi LAN Match' }
        : { red: lanMatch.opponentName, black: nickname, event: 'Xiangqi LAN Match' };
    }
    return {
      red: '红方',
      black: '黑方',
      event: mode === 'study' ? 'Xiangqi Study' : 'Xiangqi Pass-and-Play',
    };
  }, [lanMatch, mode, nickname]);

  const handleCopyPgn = useCallback(async () => {
    const names = computePgnNames();
    const pgn = await studioClient.exportPgn(names.red, names.black, names.event);
    try {
      await navigator.clipboard.writeText(pgn);
      showToast('已复制中文 PGN 棋谱到剪贴板');
    } catch {
      setPgnCache(pgn);
      setFenPgnOpen(true);
    }
  }, [computePgnNames, showToast]);

  const handleOpenFenPgn = useCallback(async () => {
    const names = computePgnNames();
    const pgn = await studioClient.exportPgn(names.red, names.black, names.event);
    setPgnCache(pgn);
    setFenPgnOpen(true);
  }, [computePgnNames]);

  const handleLoadFen = useCallback(
    async (fen: string) => {
      const next = await studioClient.loadFen(fen);
      setSnapshot(next);
      setReviewPly(null);
      resetClocks(timeControl);
      showToast('已载入指定 FEN 局面');
    },
    [resetClocks, showToast, timeControl]
  );

  const handleSelectStudyPreset = useCallback(
    async (preset: StudyPreset) => {
      await handleLoadFen(preset.fen);
      showToast(`已载入：${preset.title}`);
    },
    [handleLoadFen, showToast]
  );

  const cycleTheme = useCallback(() => {
    setThemeMode((prev) =>
      prev === 'light' ? 'dark' : prev === 'dark' ? 'system' : 'light'
    );
  }, []);

  // Desktop keyboard shortcuts & Tauri native menu events
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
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
    void studioClient
      .subscribeMenuActions((action) => {
        if (action === 'menu_new_game') void handleNewGame();
        else if (action === 'menu_undo') void handleUndo();
        else if (action === 'menu_flip_board') setFlipped((f) => !f);
        else if (action === 'menu_face_to_face') setFaceToFacePieces((v) => !v);
        else if (action === 'menu_toggle_theme') cycleTheme();
        else if (action === 'menu_copy_pgn') void handleCopyPgn();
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
  }, [cycleTheme, handleCopyPgn, handleNewGame, handleUndo, showToast, snapshot]);

  // Displayed board (live vs historical replay ply)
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

  if (!snapshot || !displayView) {
    return (
      <div
        className="flex h-full items-center justify-center text-sm"
        style={{ color: 'var(--text-secondary)' }}
      >
        正在初始化象棋内核...
      </div>
    );
  }

  const showLanLobby = mode === 'lan' && lanMatch === null;
  const interactive =
    !displayView.isReviewing &&
    snapshot.status.type === 'ongoing' &&
    (mode !== 'lan' || (lanMatch !== null && snapshot.turn === lanMatch.mySide));

  const topSide: Side = flipped ? 'red' : 'black';
  const botSide: Side = flipped ? 'black' : 'red';

  const sideTitle = (s: Side) => {
    if (mode === 'lan' && lanMatch) {
      return s === lanMatch.mySide
        ? `${nickname}（我方 · ${s === 'red' ? '红' : '黑'}）`
        : `${lanMatch.opponentName}（对手 · ${s === 'red' ? '红' : '黑'}）`;
    }
    if (mode === 'study') return s === 'red' ? '红方（自由推演）' : '黑方（自由推演）';
    return s === 'red' ? '红方' : '黑方';
  };

  const sideClockMs = (s: Side) => (s === 'red' ? redMs : blackMs);
  const showClock = activeTimeControl.initialSecs > 0 && mode !== 'study';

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
      {/* Native Top Bar */}
      <header
        className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 sm:px-5"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="font-serif-xiangqi flex h-8 w-8 items-center justify-center rounded-lg text-base font-bold text-white shadow-xs"
            style={{ background: 'var(--accent-red)' }}
          >
            帅
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-semibold leading-tight tracking-tight">中国象棋</h1>
            <p className="text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }}>
              Xiangqi Studio
            </p>
          </div>
        </div>

        {/* Mode Switcher: Real-Time Modes Unlocked + AI Cleanly Parked */}
        <nav
          aria-label="对弈模式"
          className="flex items-center gap-0.5 rounded-xl p-1"
          style={{ background: 'var(--bg-subtle)' }}
        >
          {(
            [
              ['vsHuman', '面对面'],
              ['lan', '局域网联机'],
              ['study', '推演复盘'],
            ] as [GameMode, string][]
          ).map(([m, label]) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  if (m === mode) return;
                  if (lanMatch && m !== 'lan') {
                    showToast('请先退出当前联机房间再切换模式');
                    return;
                  }
                  setMode(m);
                  if (m !== 'lan') {
                    setFlipped(false);
                    setReviewPly(null);
                  }
                }}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-all sm:px-3"
                style={{
                  background: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {m === 'lan' && lanMatch && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
                {label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setAiLockedOpen(true)}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium opacity-65 transition-opacity hover:opacity-100"
            style={{ color: 'var(--text-muted)' }}
            title="新一代 Xiangqi SI 模型训练中，暂未解锁"
          >
            <Lock className="h-3 w-3" />
            <span className="hidden sm:inline">人机</span>
          </button>
        </nav>

        {/* Right Toolbar Utilities */}
        <div className="flex items-center gap-1">
          {!showLanLobby && (
            <>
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
                onClick={() => void handleOpenFenPgn()}
                className="hidden rounded-lg p-1.5 transition-colors hover:bg-black/5 sm:inline-flex dark:hover:bg-white/5"
                title="FEN / PGN 棋谱导入导出"
              >
                <FileCode2 className="h-4 w-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            title={soundEnabled ? '关闭落子音效' : '开启落子音效'}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            title={`主题：${
              themeMode === 'system' ? '跟随系统' : themeMode === 'light' ? '宣纸浅色' : '墨韵深色'
            }`}
          >
            {themeMode === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area: Either LAN Lobby or Active Board Workspace */}
      <main className="mx-auto flex min-h-0 w-full max-w-[1320px] flex-1 flex-col gap-3 overflow-hidden p-2.5 sm:p-4 lg:flex-row lg:gap-5 lg:p-5">
        {showLanLobby ? (
          <LanLobby
            lanState={lanState}
            isTauri={isTauri}
            nickname={nickname}
            selectedSidePref={lanSidePref}
            selectedTimeControl={timeControl}
            onNicknameSave={async (name) => {
              setNickname(name);
              const st = await studioClient.lanStart(name);
              setLanState(st);
              showToast(`昵称已更新为「${name}」`);
            }}
            onSidePrefChange={setLanSidePref}
            onTimeControlChange={setTimeControl}
            onRefresh={async () => {
              await studioClient.lanRefresh();
              const st = await studioClient.lanGetState();
              setLanState(st);
            }}
            onSendInvite={async (ip, port) => {
              try {
                await studioClient.lanSendInvite(ip, port, lanSidePref, timeControl);
                const st = await studioClient.lanGetState();
                setLanState(st);
              } catch (e) {
                showToast(e instanceof Error ? e.message : String(e));
              }
            }}
            onCancelInvite={async () => {
              await studioClient.lanCancelInvite();
              setLanState((prev) => ({ ...prev, pendingOutgoingTo: null }));
            }}
          />
        ) : (
          <>
            {/* Left / Center Board Stage */}
            <section className="flex min-h-0 flex-1 flex-col items-center justify-center">
              <div className="flex h-full min-h-0 w-full max-w-[680px] flex-col gap-2">
                {/* Top Player Strip + Chess Clock */}
                <div className="flex shrink-0 items-center justify-between gap-2 px-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        background:
                          topSide === 'red' ? 'var(--accent-red)' : 'var(--accent-black)',
                        boxShadow:
                          snapshot.turn === topSide && snapshot.status.type === 'ongoing'
                            ? `0 0 0 3px ${
                                topSide === 'red' ? 'var(--accent-red-soft)' : 'var(--bg-subtle)'
                              }`
                            : 'none',
                      }}
                    />
                    <span className="truncate text-xs font-semibold">{sideTitle(topSide)}</span>
                    <div
                      className="font-serif-xiangqi hidden gap-0.5 text-xs sm:flex"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {(topSide === 'red'
                        ? capturedSummary.redCaptured
                        : capturedSummary.blackCaptured
                      )
                        .slice(-7)
                        .map((g, i) => (
                          <span key={i}>{g}</span>
                        ))}
                    </div>
                  </div>

                  {showClock && (
                    <div
                      className="tabular-nums flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold"
                      style={{
                        background:
                          snapshot.turn === topSide && snapshot.status.type === 'ongoing'
                            ? sideClockMs(topSide) < 30_000
                              ? 'var(--accent-red-soft)'
                              : 'var(--bg-elevated)'
                            : 'var(--bg-surface)',
                        borderColor:
                          snapshot.turn === topSide && snapshot.status.type === 'ongoing'
                            ? sideClockMs(topSide) < 30_000
                              ? 'var(--accent-red)'
                              : 'var(--border-strong)'
                            : 'var(--border-hairline)',
                        color:
                          sideClockMs(topSide) < 30_000
                            ? 'var(--accent-red)'
                            : 'var(--text-primary)',
                      }}
                    >
                      <Clock className="h-3 w-3 opacity-70" />
                      {formatClock(sideClockMs(topSide))}
                    </div>
                  )}
                </div>

                {/* Full-Fit Vector SVG ChessBoard */}
                <div className="relative min-h-0 flex-1">
                  <ChessBoard
                    board={displayView.board}
                    turn={displayView.turn}
                    flipped={flipped}
                    interactive={interactive}
                    inCheck={displayView.inCheck}
                    lastMove={displayView.lastMove}
                    legalMoves={snapshot.legalMoves}
                    showCoordinates={showCoords}
                    faceToFacePieces={mode === 'vsHuman' && faceToFacePieces}
                    checkBannerKey={checkBannerKey}
                    onSelectPiece={() => soundEngine.playSelect()}
                    onMove={(fr, fc, tr, tc) => void handleMove(fr, fc, tr, tc)}
                  />

                  {displayView.isReviewing && (
                    <div
                      className="pointer-events-auto absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium shadow-lg backdrop-blur-md"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-strong)',
                      }}
                    >
                      <span style={{ color: 'var(--accent-gold)' }}>复盘第 {reviewPly} 着</span>
                      <button
                        type="button"
                        onClick={() => setReviewPly(null)}
                        className="font-semibold underline underline-offset-2"
                      >
                        返回对局
                      </button>
                    </div>
                  )}

                  {statusMessage && !displayView.isReviewing && (
                    <div
                      className="surface-panel absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-2.5 shadow-xl"
                      style={{ borderColor: 'var(--accent-gold)' }}
                    >
                      <span
                        className="font-serif-xiangqi text-sm font-bold"
                        style={{ color: 'var(--accent-red)' }}
                      >
                        {statusMessage}
                      </span>
                      {mode === 'lan' && lanMatch ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await studioClient.lanRequestRematch();
                            setPendingLanAction('已发送再来一局邀请，等待对手确认...');
                          }}
                          className="rounded-lg px-3 py-1 text-xs font-semibold text-white"
                          style={{ background: 'var(--accent-red)' }}
                        >
                          再来一局
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleNewGame()}
                          className="rounded-lg px-3 py-1 text-xs font-semibold text-white"
                          style={{ background: 'var(--accent-red)' }}
                        >
                          再来一局
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom Player Strip + Chess Clock */}
                <div className="flex shrink-0 items-center justify-between gap-2 px-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        background:
                          botSide === 'red' ? 'var(--accent-red)' : 'var(--accent-black)',
                        boxShadow:
                          snapshot.turn === botSide && snapshot.status.type === 'ongoing'
                            ? `0 0 0 3px ${
                                botSide === 'red' ? 'var(--accent-red-soft)' : 'var(--bg-subtle)'
                              }`
                            : 'none',
                      }}
                    />
                    <span className="truncate text-xs font-semibold">{sideTitle(botSide)}</span>
                    <div
                      className="font-serif-xiangqi hidden gap-0.5 text-xs sm:flex"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {(botSide === 'red'
                        ? capturedSummary.redCaptured
                        : capturedSummary.blackCaptured
                      )
                        .slice(-7)
                        .map((g, i) => (
                          <span key={i}>{g}</span>
                        ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowCoords((v) => !v)}
                      className="text-[11px] transition-colors hover:underline"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {showCoords ? '隐藏坐标' : '显示坐标'}
                    </button>

                    {showClock && (
                      <div
                        className="tabular-nums flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold"
                        style={{
                          background:
                            snapshot.turn === botSide && snapshot.status.type === 'ongoing'
                              ? sideClockMs(botSide) < 30_000
                                ? 'var(--accent-red-soft)'
                                : 'var(--bg-elevated)'
                              : 'var(--bg-surface)',
                          borderColor:
                            snapshot.turn === botSide && snapshot.status.type === 'ongoing'
                              ? sideClockMs(botSide) < 30_000
                                ? 'var(--accent-red)'
                                : 'var(--border-strong)'
                              : 'var(--border-hairline)',
                          color:
                            sideClockMs(botSide) < 30_000
                              ? 'var(--accent-red)'
                              : 'var(--text-primary)',
                        }}
                      >
                        <Clock className="h-3 w-3 opacity-70" />
                        {formatClock(sideClockMs(botSide))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Right Desktop SidePanel */}
            <div className="hidden h-full w-[356px] shrink-0 lg:block xl:w-[380px]">
              <SidePanel
                mode={mode}
                status={snapshot.status}
                history={snapshot.history}
                reviewPly={reviewPly}
                canUndo={snapshot.canUndo}
                timeControl={timeControl}
                clockPaused={clockPaused}
                faceToFacePieces={faceToFacePieces}
                lanMatch={lanMatch}
                chatMessages={chatMessages}
                pendingLanAction={pendingLanAction}
                onTimeControlChange={(tc) => {
                  setTimeControl(tc);
                  resetClocks(tc);
                }}
                onToggleClockPause={() => setClockPaused((p) => !p)}
                onToggleFaceToFace={() => setFaceToFacePieces((v) => !v)}
                onReviewPlyChange={setReviewPly}
                onUndo={() => void handleUndo()}
                onOfferDraw={() => void handleOfferDraw()}
                onResign={() => void handleResign()}
                onNewGame={() => void handleNewGame()}
                onCopyPgn={() => void handleCopyPgn()}
                onOpenFenModal={() => void handleOpenFenPgn()}
                onSelectStudyPreset={(p) => void handleSelectStudyPreset(p)}
                onLanSendChat={async (text) => {
                  await studioClient.lanSendChat(text);
                  setChatMessages((prev) => [
                    ...prev.slice(-24),
                    {
                      id: `mine_${Date.now()}`,
                      fromName: nickname,
                      isMine: true,
                      text,
                      timestampMs: Date.now(),
                    },
                  ]);
                }}
                onLanRequestRematch={async () => {
                  await studioClient.lanRequestRematch();
                  setPendingLanAction('已发送再来一局邀请，等待对手确认...');
                }}
                onLanLeaveMatch={async () => {
                  await studioClient.lanLeaveMatch();
                  setLanMatch(null);
                  setPendingLanAction(null);
                  setLanState((prev) => ({ ...prev, activeMatch: null }));
                  showToast('已退出联机房间');
                }}
              />
            </div>
          </>
        )}
      </main>

      {/* Mobile Native Bottom Action Bar */}
      {!showLanLobby && (
        <footer
          className="grid shrink-0 grid-cols-5 border-t px-2 py-1.5 lg:hidden"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <button
            type="button"
            onClick={() => (mode === 'lan' ? setMobileSheetOpen(true) : void handleNewGame())}
            className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px]"
            style={{ color: 'var(--accent-red)' }}
          >
            {mode === 'lan' ? <Wifi className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            <span>{mode === 'lan' ? '房间' : '新局'}</span>
          </button>

          <button
            type="button"
            disabled={!snapshot.canUndo}
            onClick={() => void handleUndo()}
            className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] disabled:opacity-35"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="h-4 w-4" />
            <span>悔棋</span>
          </button>

          <button
            type="button"
            disabled={snapshot.status.type !== 'ongoing'}
            onClick={() => void handleResign()}
            className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] disabled:opacity-35"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Flag className="h-4 w-4" />
            <span>认输</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px]"
            style={{ color: 'var(--accent-gold)' }}
          >
            <BookOpen className="h-4 w-4" />
            <span>棋谱</span>
          </button>

          <button
            type="button"
            onClick={() => void handleOpenFenPgn()}
            className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <FileCode2 className="h-4 w-4" />
            <span>PGN</span>
          </button>
        </footer>
      )}

      {/* Mobile Slide-Up Sheet */}
      {mobileSheetOpen && !showLanLobby && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/45 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="flex h-[80vh] w-full flex-col rounded-t-3xl p-3"
            style={{ background: 'var(--bg-app)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-sm font-semibold">对局控制与棋谱</span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="rounded-lg p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <SidePanel
                mode={mode}
                status={snapshot.status}
                history={snapshot.history}
                reviewPly={reviewPly}
                canUndo={snapshot.canUndo}
                timeControl={timeControl}
                clockPaused={clockPaused}
                faceToFacePieces={faceToFacePieces}
                lanMatch={lanMatch}
                chatMessages={chatMessages}
                pendingLanAction={pendingLanAction}
                onTimeControlChange={(tc) => {
                  setTimeControl(tc);
                  resetClocks(tc);
                }}
                onToggleClockPause={() => setClockPaused((p) => !p)}
                onToggleFaceToFace={() => setFaceToFacePieces((v) => !v)}
                onReviewPlyChange={setReviewPly}
                onUndo={() => {
                  setMobileSheetOpen(false);
                  void handleUndo();
                }}
                onOfferDraw={() => {
                  setMobileSheetOpen(false);
                  void handleOfferDraw();
                }}
                onResign={() => {
                  setMobileSheetOpen(false);
                  void handleResign();
                }}
                onNewGame={() => {
                  setMobileSheetOpen(false);
                  void handleNewGame();
                }}
                onCopyPgn={() => void handleCopyPgn()}
                onOpenFenModal={() => {
                  setMobileSheetOpen(false);
                  void handleOpenFenPgn();
                }}
                onSelectStudyPreset={(p) => {
                  setMobileSheetOpen(false);
                  void handleSelectStudyPreset(p);
                }}
                onLanSendChat={async (text) => {
                  await studioClient.lanSendChat(text);
                  setChatMessages((prev) => [
                    ...prev.slice(-24),
                    {
                      id: `mine_${Date.now()}`,
                      fromName: nickname,
                      isMine: true,
                      text,
                      timestampMs: Date.now(),
                    },
                  ]);
                }}
                onLanRequestRematch={async () => {
                  setMobileSheetOpen(false);
                  await studioClient.lanRequestRematch();
                  setPendingLanAction('已发送再来一局邀请，等待对手确认...');
                }}
                onLanLeaveMatch={async () => {
                  setMobileSheetOpen(false);
                  await studioClient.lanLeaveMatch();
                  setLanMatch(null);
                  setPendingLanAction(null);
                  setLanState((prev) => ({ ...prev, activeMatch: null }));
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <AiLockedModal open={aiLockedOpen} onClose={() => setAiLockedOpen(false)} />
      <LanPromptModal
        prompt={lanPrompt}
        onRespond={(acc) => void handleLanPromptRespond(acc)}
      />
      <FenPgnModal
        open={fenPgnOpen}
        currentFen={snapshot.fen}
        currentPgn={pgnCache}
        allowImportFen={mode !== 'lan'}
        onClose={() => setFenPgnOpen(false)}
        onLoadFen={handleLoadFen}
      />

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
