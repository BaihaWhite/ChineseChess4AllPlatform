import React, { useEffect, useRef } from 'react';
import {
  BookMarked,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Handshake,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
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
  TimeControl,
} from '../types/protocol';

interface SidePanelProps {
  mode: GameMode;
  status: GameStatus;
  history: MoveHistoryEntry[];
  reviewPly: number | null;
  canUndo: boolean;
  timeControl: TimeControl;
  clockPaused: boolean;
  lanMatch: LanMatchInfo | null;
  chatMessages: ChatMessage[];
  pendingLanAction: string | null;
  onToggleClockPause: () => void;
  onReviewPlyChange: (ply: number | null) => void;
  onUndo: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onNewGame: () => void;
  onCopyPgn: () => void;
  onOpenStudySelect: () => void;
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
  lanMatch,
  chatMessages,
  pendingLanAction,
  onToggleClockPause,
  onReviewPlyChange,
  onUndo,
  onOfferDraw,
  onResign,
  onNewGame,
  onCopyPgn,
  onOpenStudySelect,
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
      {/* Focused Mode Action Strip (All settings moved to secondary Setup/Settings screens) */}
      {mode === 'vsHuman' && (
        <div
          className="space-y-2.5 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">对局操作</span>
            {timeControl.initialSecs > 0 && isOngoing && (
              <button
                type="button"
                onClick={onToggleClockPause}
                className="tactile-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                style={{ color: clockPaused ? 'var(--accent-red)' : 'var(--text-secondary)' }}
              >
                {clockPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                {clockPaused ? '继续计时' : '暂停棋钟'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!isOngoing}
              onClick={onOfferDraw}
              className="tactile-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium disabled:opacity-35"
            >
              <Handshake className="h-3.5 w-3.5" />
              协议和棋
            </button>
            <button
              type="button"
              disabled={!isOngoing}
              onClick={onResign}
              className="tactile-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium disabled:opacity-35"
              style={{ color: 'var(--accent-red)' }}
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
                联机中 · {lanMatch.opponentName}
              </span>
            </div>
            <button
              type="button"
              onClick={onLanLeaveMatch}
              className="tactile-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
            >
              <LogOut className="h-3 w-3" />
              退出
            </button>
          </div>

          {pendingLanAction && (
            <div
              className="rounded-xl px-3 py-2 text-xs font-medium"
              style={{ background: 'var(--accent-gold-soft)', color: 'var(--accent-gold)' }}
            >
              {pendingLanAction}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {isOngoing ? (
              <>
                <button
                  type="button"
                  disabled={!canUndo || pendingLanAction !== null}
                  onClick={onUndo}
                  className="tactile-btn-secondary inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-35"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  悔棋
                </button>
                <button
                  type="button"
                  disabled={pendingLanAction !== null}
                  onClick={onOfferDraw}
                  className="tactile-btn-secondary inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium disabled:opacity-35"
                >
                  <Handshake className="h-3.5 w-3.5" />
                  提和
                </button>
                <button
                  type="button"
                  onClick={onResign}
                  className="tactile-btn-secondary inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium"
                  style={{ color: 'var(--accent-red)' }}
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
                className="tactile-btn-primary col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                请求交换先后手再来一局
              </button>
            )}
          </div>

          {/* Quick Chat */}
          <div>
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {QUICK_CHAT_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => onLanSendChat(phrase)}
                  className="tactile-btn-secondary inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px]"
                >
                  <Send className="h-2.5 w-2.5 opacity-60" />
                  {phrase}
                </button>
              ))}
            </div>
            {chatMessages.length > 0 && (
              <div
                className="max-h-20 space-y-1 overflow-y-auto rounded-xl px-2.5 py-1.5 text-[11px]"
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
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <BookMarked className="h-3.5 w-3.5" style={{ color: 'var(--accent-gold)' }} />
            <span>自由推演中</span>
          </div>
          <button
            type="button"
            onClick={onOpenStudySelect}
            className="tactile-btn-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium"
          >
            更换残局
          </button>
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
                className="text-[11px] font-semibold"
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

        {/* Bottom Step Replay & Match Primary Controls */}
        <div
          className="flex items-center justify-between border-t px-3 py-2.5"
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                className="tactile-btn-secondary flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium disabled:opacity-35"
                title="悔棋 (Ctrl/Cmd + Z)"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                悔棋
              </button>
              <button
                type="button"
                onClick={onNewGame}
                className="tactile-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                title="重开一局 (Ctrl/Cmd + N)"
              >
                重开
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
