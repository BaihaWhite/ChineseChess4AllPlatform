import React, { useEffect, useRef } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  RotateCcw,
  Sparkles,
  Square,
  Wifi,
} from 'lucide-react';
import {
  DIFFICULTIES,
  DifficultyConfig,
  EngineTarget,
  GameMode,
  MoveHistoryEntry,
  RemoteSiConnectionInfo,
  SearchInfo,
  Side,
} from '../types/protocol';
import { formatEvalLabel } from './WdlBar';

interface InspectorPanelProps {
  mode: GameMode;
  playerSide: Side;
  difficulty: DifficultyConfig;
  engineTarget: EngineTarget;
  remoteSi: RemoteSiConnectionInfo;
  aiThinking: boolean;
  searchInfo: SearchInfo | null;
  history: MoveHistoryEntry[];
  reviewPly: number | null;
  canUndo: boolean;
  onDifficultyChange: (d: DifficultyConfig) => void;
  onPlayerSideChange: (s: Side) => void;
  onReviewPlyChange: (ply: number | null) => void;
  onTriggerAnalyze: () => void;
  onStopSearch: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  onOpenEngineModal: () => void;
}

function formatNodes(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  mode,
  playerSide,
  difficulty,
  engineTarget,
  remoteSi,
  aiThinking,
  searchInfo,
  history,
  reviewPly,
  canUndo,
  onDifficultyChange,
  onPlayerSideChange,
  onReviewPlyChange,
  onTriggerAnalyze,
  onStopSearch,
  onUndo,
  onNewGame,
  onOpenEngineModal,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activePly = reviewPly ?? history.length;

  useEffect(() => {
    if (reviewPly === null && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history.length, reviewPly]);

  // Group move entries into Red/Black round pairs
  const movePairs: { round: number; red?: MoveHistoryEntry; black?: MoveHistoryEntry }[] = [];
  for (let i = 0; i < history.length; i += 2) {
    movePairs.push({
      round: Math.floor(i / 2) + 1,
      red: history[i],
      black: history[i + 1],
    });
  }

  const wdl = searchInfo?.wdl ?? { redWin: 0.35, draw: 0.3, blackWin: 0.35 };
  const redPct = Math.round(wdl.redWin * 100);
  const drawPct = Math.round(wdl.draw * 100);
  const blackPct = Math.max(0, 100 - redPct - drawPct);

  return (
    <aside className="surface-panel flex h-full w-full flex-col overflow-hidden rounded-2xl">
      {/* Section 1: Engine Telemetry & WDL */}
      <div
        className="border-b px-4 py-3.5"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenEngineModal}
            className="flex items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            title="点击切换本地 NNUE 或配置远程 4×3080 SI"
          >
            {engineTarget === 'remoteSi' ? (
              <Wifi
                className="h-3.5 w-3.5"
                style={{ color: remoteSi.connected ? '#1d8f72' : 'var(--accent-red)' }}
              />
            ) : (
              <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--accent-gold)' }} />
            )}
            <span className="text-xs font-semibold tracking-wide">
              {engineTarget === 'remoteSi'
                ? remoteSi.modelName || '远程 4×3080 SI'
                : searchInfo?.modelName || '本地 NNUE 引擎'}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            {aiThinking ? (
              <button
                type="button"
                onClick={onStopSearch}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: 'var(--accent-red-soft)',
                  color: 'var(--accent-red)',
                }}
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                停止
              </button>
            ) : (
              <button
                type="button"
                onClick={onTriggerAnalyze}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: 'var(--accent-gold-soft)',
                  color: 'var(--accent-gold)',
                }}
                title="立即运行引擎分析当前局面"
              >
                <Sparkles className="h-3 w-3" />
                {mode === 'analysis' ? '深度分析' : '提示一着'}
              </button>
            )}
          </div>
        </div>

        {/* Live Telemetry Stats Row */}
        <div className="mb-2.5 grid grid-cols-3 gap-2">
          <div
            className="rounded-lg px-2.5 py-1.5"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              局势评估
            </div>
            <div
              className="tabular-nums text-sm font-bold"
              style={{
                color:
                  (searchInfo?.scoreCp ?? 0) > 25 || (searchInfo?.mateIn ?? 0) > 0
                    ? 'var(--accent-red)'
                    : 'var(--text-primary)',
              }}
            >
              {formatEvalLabel(searchInfo?.scoreCp ?? null, searchInfo?.mateIn ?? null)}
            </div>
          </div>

          <div
            className="rounded-lg px-2.5 py-1.5"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              深度 / 节点
            </div>
            <div className="tabular-nums text-sm font-semibold">
              D{searchInfo?.depth ?? 0}
              <span className="ml-1 text-[11px] font-normal" style={{ color: 'var(--text-secondary)' }}>
                {formatNodes(searchInfo?.nodes ?? 0)}
              </span>
            </div>
          </div>

          <div
            className="rounded-lg px-2.5 py-1.5"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              速度 NPS
            </div>
            <div className="tabular-nums text-sm font-semibold">
              {formatNodes(searchInfo?.nps ?? 0)}/s
            </div>
          </div>
        </div>

        {/* WDL Breakdown */}
        <div className="mb-2 flex items-center justify-between text-[11px] tabular-nums">
          <span style={{ color: 'var(--accent-red)' }}>红胜 {redPct}%</span>
          <span style={{ color: 'var(--text-muted)' }}>和 {drawPct}%</span>
          <span style={{ color: 'var(--text-secondary)' }}>黑胜 {blackPct}%</span>
        </div>

        {/* Principal Variation (PV) Chinese Line */}
        <div
          className="min-h-[30px] rounded-lg px-2.5 py-1.5 text-xs leading-relaxed"
          style={{
            background: 'var(--bg-app)',
            color: 'var(--text-secondary)',
          }}
        >
          {searchInfo && searchInfo.pvChinese.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span
                className="mr-0.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--accent-gold)' }}
              >
                PV
              </span>
              {searchInfo.pvChinese.slice(0, 6).map((m, i) => (
                <span
                  key={`${m}-${i}`}
                  className={i === 0 ? 'font-semibold' : ''}
                  style={{ color: i === 0 ? 'var(--text-primary)' : undefined }}
                >
                  {m}
                </span>
              ))}
              {searchInfo.egtbHit && (
                <span className="ml-auto rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  EGTB
                </span>
              )}
            </div>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>
              {aiThinking ? '引擎推演中...' : '落子或点击「提示一着」查看主变招'}
            </span>
          )}
        </div>
      </div>

      {/* Section 2: Difficulty & Side (shown in PvAI mode) */}
      {mode === 'vsAi' && (
        <div
          className="border-b px-4 py-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              棋力档位
            </span>
            <div className="flex items-center gap-1 rounded-lg p-0.5" style={{ background: 'var(--bg-subtle)' }}>
              {(['red', 'black'] as Side[]).map((s) => {
                const active = playerSide === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onPlayerSideChange(s)}
                    className="rounded-md px-2 py-0.5 text-[11px] font-medium transition-all"
                    style={{
                      background: active ? 'var(--bg-elevated)' : 'transparent',
                      color: active
                        ? s === 'red'
                          ? 'var(--accent-red)'
                          : 'var(--text-primary)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {s === 'red' ? '执红' : '执黑'}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="grid grid-cols-4 gap-1 rounded-xl p-1"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {DIFFICULTIES.map((d) => {
              const active = d.id === difficulty.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onDifficultyChange(d)}
                  className="rounded-lg py-1.5 text-center text-xs font-medium transition-all"
                  style={{
                    background: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                  }}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 3: Chinese Move Notation History */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className="flex items-center justify-between border-b px-4 py-2"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            对局棋谱 · {history.length} 着
          </span>
          {reviewPly !== null && (
            <button
              type="button"
              onClick={() => onReviewPlyChange(null)}
              className="text-[11px] font-medium"
              style={{ color: 'var(--accent-gold)' }}
            >
              回到最新
            </button>
          )}
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {movePairs.length === 0 ? (
            <div
              className="flex h-full min-h-[120px] flex-col items-center justify-center gap-1 text-center text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>棋局伊始，红方先行</span>
              <span className="text-[11px]">支持点击落子或直接拖拽棋子</span>
            </div>
          ) : (
            <div className="space-y-0.5">
              {movePairs.map((pair) => (
                <div
                  key={pair.round}
                  className="grid grid-cols-[34px_1fr_1fr] items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs"
                >
                  <span
                    className="tabular-nums text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {pair.round}.
                  </span>

                  {pair.red && (
                    <button
                      type="button"
                      onClick={() =>
                        onReviewPlyChange(
                          pair.red!.ply === history.length ? null : pair.red!.ply
                        )
                      }
                      className="rounded-md px-2 py-1 text-left font-medium transition-colors"
                      style={{
                        background:
                          activePly === pair.red.ply
                            ? 'var(--accent-red-soft)'
                            : 'transparent',
                        color:
                          activePly === pair.red.ply
                            ? 'var(--accent-red)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {pair.red.chinese}
                    </button>
                  )}

                  {pair.black ? (
                    <button
                      type="button"
                      onClick={() =>
                        onReviewPlyChange(
                          pair.black!.ply === history.length ? null : pair.black!.ply
                        )
                      }
                      className="rounded-md px-2 py-1 text-left font-medium transition-colors"
                      style={{
                        background:
                          activePly === pair.black.ply
                            ? 'var(--bg-subtle)'
                            : 'transparent',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {pair.black.chinese}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Step Review Controls */}
        <div
          className="flex items-center justify-between border-t px-3 py-2"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={history.length === 0 || activePly === 0}
              onClick={() => onReviewPlyChange(0)}
              className="rounded-lg p-1.5 transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/5"
              title="开局"
            >
              <ChevronFirst className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={history.length === 0 || activePly === 0}
              onClick={() => onReviewPlyChange(Math.max(0, activePly - 1))}
              className="rounded-lg p-1.5 transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/5"
              title="上一步 (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={reviewPly === null}
              onClick={() => {
                const next = activePly + 1;
                onReviewPlyChange(next >= history.length ? null : next);
              }}
              className="rounded-lg p-1.5 transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/5"
              title="下一步 (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={reviewPly === null}
              onClick={() => onReviewPlyChange(null)}
              className="rounded-lg p-1.5 transition-colors hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/5"
              title="回到最新"
            >
              <ChevronLast className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canUndo || aiThinking}
              onClick={onUndo}
              className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/5"
              style={{ borderColor: 'var(--border-strong)' }}
              title="悔棋 (Ctrl/Cmd + Z)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              悔棋
            </button>
            <button
              type="button"
              onClick={onNewGame}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              style={{ background: 'var(--accent-red)' }}
              title="新局 (Ctrl/Cmd + N)"
            >
              新局
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
