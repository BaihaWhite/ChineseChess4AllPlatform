import React, { useEffect, useRef } from 'react';
import {
  BookMarked,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Flag,
  Handshake,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Wifi,
} from 'lucide-react';
import {
  ChatMessage,
  GameMode,
  GameStatus,
  LanMatchInfo,
  MoveHistoryEntry,
  QUICK_CHAT_PHRASES,
  STUDY_PRESETS,
  StudyPreset,
  TIME_PRESETS,
  TimeControl,
} from '../types/protocol';

interface SidePanelProps {
  mode: GameMode;
  status: GameStatus;
  history: MoveHistoryEntry[];
  reviewPly: number | null;
  canUndo: boolean;
  // Pass-and-Play PvP options
  timeControl: TimeControl;
  clockPaused: boolean;
  faceToFacePieces: boolean;
  // LAN match options
  lanMatch: LanMatchInfo | null;
  chatMessages: ChatMessage[];
  pendingLanAction: string | null;
  // Handlers
  onTimeControlChange: (tc: TimeControl) => void;
  onToggleClockPause: () => void;
  onToggleFaceToFace: () => void;
  onReviewPlyChange: (ply: number | null) => void;
  onUndo: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onNewGame: () => void;
  onCopyPgn: () => void;
  onOpenFenModal: () => void;
  onSelectStudyPreset: (preset: StudyPreset) => void;
  onLanSendChat: (text: string) => void;
  onLanRequestRematch: () => void;
  onLanLeaveMatch: () => void;
}

export const SidePanel: React.FC<SidePanelProps> = ({
  mode,
  status,
  history,
  reviewPly,
  canUndo,
  timeControl,
  clockPaused,
  faceToFacePieces,
  lanMatch,
  chatMessages,
  pendingLanAction,
  onTimeControlChange,
  onToggleClockPause,
  onToggleFaceToFace,
  onReviewPlyChange,
  onUndo,
  onOfferDraw,
  onResign,
  onNewGame,
  onCopyPgn,
  onOpenFenModal,
  onSelectStudyPreset,
  onLanSendChat,
  onLanRequestRematch,
  onLanLeaveMatch,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activePly = reviewPly ?? history.length;
  const isOngoing = status.type === 'ongoing';

  useEffect(() => {
    if (reviewPly === null && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history.length, reviewPly]);

  const movePairs: { round: number; red?: MoveHistoryEntry; black?: MoveHistoryEntry }[] = [];
  for (let i = 0; i < history.length; i += 2) {
    movePairs.push({
      round: Math.floor(i / 2) + 1,
      red: history[i],
      black: history[i + 1],
    });
  }

  return (
    <aside className="surface-panel flex h-full w-full flex-col overflow-hidden rounded-2xl">
      {/* Mode-Specific Top Control Section */}
      {mode === 'vsHuman' && (
        <div
          className="space-y-3 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Clock className="h-3.5 w-3.5" style={{ color: 'var(--accent-gold)' }} />
              <span>面对面双人 · 棋钟设置</span>
            </div>
            {timeControl.initialSecs > 0 && isOngoing && (
              <button
                type="button"
                onClick={onToggleClockPause}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
                style={{
                  background: clockPaused ? 'var(--accent-red-soft)' : 'var(--bg-subtle)',
                  color: clockPaused ? 'var(--accent-red)' : 'var(--text-secondary)',
                }}
              >
                {clockPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                {clockPaused ? '继续计时' : '暂停'}
              </button>
            )}
          </div>

          <div
            className="grid grid-cols-4 gap-1 rounded-xl p-1"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {TIME_PRESETS.map((preset) => {
              const active =
                preset.control.initialSecs === timeControl.initialSecs &&
                preset.control.incrementSecs === timeControl.incrementSecs;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onTimeControlChange(preset.control)}
                  className="rounded-lg py-1.5 text-center text-xs font-medium transition-all"
                  style={{
                    background: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Tabletop Face-to-Face Piece Rotation Switch */}
          <button
            type="button"
            onClick={onToggleFaceToFace}
            className="flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors"
            style={{
              background: faceToFacePieces ? 'var(--accent-gold-soft)' : 'var(--bg-app)',
              borderColor: faceToFacePieces ? 'var(--accent-gold)' : 'var(--border-hairline)',
            }}
          >
            <div className="flex items-center gap-2">
              <RotateCw
                className="h-3.5 w-3.5"
                style={{ color: faceToFacePieces ? 'var(--accent-gold)' : 'var(--text-muted)' }}
              />
              <div>
                <div className="font-medium">桌面平放对坐模式</div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  上方棋子自动倒转 180°，双方正向读子
                </div>
              </div>
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{
                background: faceToFacePieces ? 'var(--accent-gold)' : 'var(--bg-subtle)',
                color: faceToFacePieces ? '#fff' : 'var(--text-muted)',
              }}
            >
              {faceToFacePieces ? '已开' : '关闭'}
            </span>
          </button>

          {/* Local PvP Match Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!isOngoing}
              onClick={onOfferDraw}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/5"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <Handshake className="h-3.5 w-3.5" />
              协议和棋
            </button>
            <button
              type="button"
              disabled={!isOngoing}
              onClick={onResign}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/5"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--accent-red)' }}
            >
              <Flag className="h-3.5 w-3.5" />
              当前方认输
            </button>
          </div>
        </div>
      )}

      {mode === 'lan' && lanMatch && (
        <div
          className="space-y-3 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wifi className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-xs font-semibold">
                联机对战 · {lanMatch.opponentName}
              </span>
            </div>
            <button
              type="button"
              onClick={onLanLeaveMatch}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
            >
              <LogOut className="h-3 w-3" />
              退出房间
            </button>
          </div>

          {pendingLanAction && (
            <div
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium"
              style={{ background: 'var(--accent-gold-soft)', color: 'var(--accent-gold)' }}
            >
              {pendingLanAction}
            </div>
          )}

          {/* LAN Negotiated Actions */}
          <div className="grid grid-cols-3 gap-1.5">
            {isOngoing ? (
              <>
                <button
                  type="button"
                  disabled={!canUndo || pendingLanAction !== null}
                  onClick={onUndo}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  请求悔棋
                </button>
                <button
                  type="button"
                  disabled={pendingLanAction !== null}
                  onClick={onOfferDraw}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <Handshake className="h-3.5 w-3.5" />
                  提和
                </button>
                <button
                  type="button"
                  onClick={onResign}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--accent-red)' }}
                >
                  <Flag className="h-3.5 w-3.5" />
                  认输
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={pendingLanAction !== null}
                onClick={onLanRequestRematch}
                className="col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                style={{ background: 'var(--accent-red)' }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                请求交换先后手再来一局
              </button>
            )}
          </div>

          {/* Quick Polite Chat */}
          <div>
            <div className="mb-1.5 flex flex-wrap gap-1">
              {QUICK_CHAT_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => onLanSendChat(phrase)}
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                  style={{
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Send className="h-2.5 w-2.5 opacity-60" />
                  {phrase}
                </button>
              ))}
            </div>
            {chatMessages.length > 0 && (
              <div
                className="max-h-20 space-y-1 overflow-y-auto rounded-lg px-2.5 py-1.5 text-[11px]"
                style={{ background: 'var(--bg-app)' }}
              >
                {chatMessages.slice(-5).map((m) => (
                  <div key={m.id}>
                    <span
                      className="font-semibold"
                      style={{ color: m.isMine ? 'var(--accent-gold)' : 'var(--accent-red)' }}
                    >
                      {m.isMine ? '我' : m.fromName}：
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>{m.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {mode === 'study' && (
        <div
          className="space-y-2.5 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <BookMarked className="h-3.5 w-3.5" style={{ color: 'var(--accent-gold)' }} />
              <span>推演摆局 · 经典残局</span>
            </div>
            <button
              type="button"
              onClick={onOpenFenModal}
              className="text-[11px] font-medium"
              style={{ color: 'var(--accent-gold)' }}
            >
              自定义 FEN
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {STUDY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectStudyPreset(preset)}
                className="rounded-xl border px-2.5 py-2 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                style={{
                  background: 'var(--bg-app)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="text-xs font-semibold">{preset.title}</div>
                <div className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {preset.subtitle}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Shared Move Notation History & Step Replay */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className="flex items-center justify-between border-b px-4 py-2"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            中文纵线棋谱 · {history.length} 着
          </span>
          <div className="flex items-center gap-2">
            {reviewPly !== null && (
              <button
                type="button"
                onClick={() => onReviewPlyChange(null)}
                className="text-[11px] font-medium"
                style={{ color: 'var(--accent-gold)' }}
              >
                回最新
              </button>
            )}
            <button
              type="button"
              onClick={onCopyPgn}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              style={{ color: 'var(--text-secondary)' }}
              title="复制中文 PGN 棋谱"
            >
              <Copy className="h-3 w-3" />
              PGN
            </button>
          </div>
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
                  <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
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
                          activePly === pair.red.ply ? 'var(--accent-red-soft)' : 'transparent',
                        color:
                          activePly === pair.red.ply ? 'var(--accent-red)' : 'var(--text-primary)',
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
                          activePly === pair.black.ply ? 'var(--bg-subtle)' : 'transparent',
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

        {/* Bottom Replay & Quick Control Bar */}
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
              title="最新局面"
            >
              <ChevronLast className="h-4 w-4" />
            </button>
          </div>

          {mode !== 'lan' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canUndo}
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
          )}
        </div>
      </div>
    </aside>
  );
};
