import React, { useState } from 'react';
import { Check, Copy, Cpu, Lock, X } from 'lucide-react';
import { LanInvite, TimeControl } from '../types/protocol';

function formatTimeRule(tc: TimeControl): string {
  if (tc.initialSecs === 0) return '不限时';
  const mins = Math.round(tc.initialSecs / 60);
  return tc.incrementSecs > 0 ? `${mins}分 + ${tc.incrementSecs}秒` : `${mins}分钟包干`;
}

interface AiLockedModalProps {
  open: boolean;
  onClose: () => void;
}

export const AiLockedModal: React.FC<AiLockedModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="surface-panel w-full max-w-md rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg"
              style={{ background: 'var(--accent-gold-soft)', color: 'var(--accent-gold)' }}
            >
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">人机对战 · 待解锁</h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Xiangqi SI 新一代神经网络模型筹备中
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          旧版 NNUE 引擎已彻底下线。当前版本优先开放全部<strong>实时对战与研习模式</strong>（面对面双人棋钟、局域网实时联机、残局与 PGN 复盘）。待 4×RTX 3080 集群完成新一代 <strong>Xiangqi SI</strong> 训练后，将在此无缝解锁：
        </p>

        <div
          className="mt-3.5 space-y-2 rounded-xl p-3.5 text-xs"
          style={{ background: 'var(--bg-app)' }}
        >
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-gold)' }} />
            <span>Rust `u128` 位棋盘 + 路径依赖中规/亚规禁手裁判（已就绪）</span>
          </div>
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <span style={{ color: 'var(--text-secondary)' }}>
              阶段一：Pikafish MultiPV 软标签蒸馏 + ResNet/Transformer 对标
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <span style={{ color: 'var(--text-secondary)' }}>
              阶段二/三：多线程 MCTS + 实时 WDL 胜率条与主变招箭头接入
            </span>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-1.5 text-xs font-semibold text-white"
            style={{ background: 'var(--accent-red)' }}
          >
            先去实时对战
          </button>
        </div>
      </div>
    </div>
  );
};

export type LanPromptState =
  | { kind: 'invite'; invite: LanInvite }
  | { kind: 'undo'; byName: string }
  | { kind: 'draw'; byName: string }
  | { kind: 'rematch'; byName: string };

interface LanPromptModalProps {
  prompt: LanPromptState | null;
  onRespond: (accepted: boolean) => void;
}

export const LanPromptModal: React.FC<LanPromptModalProps> = ({ prompt, onRespond }) => {
  if (!prompt) return null;

  let title = '';
  let body = '';
  let acceptLabel = '同意';
  let rejectLabel = '拒绝';

  if (prompt.kind === 'invite') {
    const inv = prompt.invite;
    const mySideDesc =
      inv.inviterSide === 'red'
        ? '你将执黑后行'
        : inv.inviterSide === 'black'
        ? '你将执红先行'
        : '随机分配红黑先后手';
    title = '收到局域网对战邀请';
    body = `${inv.fromName}（${inv.fromIp}）邀请你对弈，${mySideDesc}，计时规则：${formatTimeRule(inv.timeControl)}。`;
    acceptLabel = '接受应战';
    rejectLabel = '婉拒';
  } else if (prompt.kind === 'undo') {
    title = '对手请求悔棋';
    body = `${prompt.byName} 请求撤销上一步走子，是否同意？`;
  } else if (prompt.kind === 'draw') {
    title = '对手提议和棋';
    body = `${prompt.byName} 提议本局握手言和，是否接受？`;
    acceptLabel = '同意和棋';
  } else if (prompt.kind === 'rematch') {
    title = '再来一局邀请';
    body = `${prompt.byName} 邀请交换先后手再来一局，是否开始？`;
    acceptLabel = '再来一局';
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="surface-panel w-full max-w-sm rounded-2xl p-5">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {body}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onRespond(false)}
            className="rounded-xl border px-4 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            {rejectLabel}
          </button>
          <button
            type="button"
            onClick={() => onRespond(true)}
            className="rounded-xl px-4 py-1.5 text-xs font-semibold text-white"
            style={{ background: 'var(--accent-red)' }}
          >
            {acceptLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

interface FenPgnModalProps {
  open: boolean;
  currentFen: string;
  currentPgn: string;
  allowImportFen: boolean;
  onClose: () => void;
  onLoadFen: (fen: string) => Promise<void>;
}

export const FenPgnModal: React.FC<FenPgnModalProps> = ({
  open,
  currentFen,
  currentPgn,
  allowImportFen,
  onClose,
  onLoadFen,
}) => {
  const [tab, setTab] = useState<'fen' | 'pgn'>('fen');
  const [fenInput, setFenInput] = useState(currentFen);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setFenInput(currentFen);
      setError(null);
      setCopied(false);
    }
  }, [open, currentFen]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(tab === 'fen' ? currentFen : currentPgn);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleApply = async () => {
    try {
      setError(null);
      await onLoadFen(fenInput.trim());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="surface-panel w-full max-w-lg rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div
            className="flex gap-1 rounded-xl p-1"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {(
              [
                ['fen', 'FEN 局面'],
                ['pgn', '中文 PGN 棋谱'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setTab(k);
                  setCopied(false);
                }}
                className="rounded-lg px-3 py-1 text-xs font-medium transition-all"
                style={{
                  background: tab === k ? 'var(--bg-elevated)' : 'transparent',
                  color: tab === k ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === 'fen' ? (
          <>
            <textarea
              rows={3}
              value={fenInput}
              readOnly={!allowImportFen}
              onChange={(e) => setFenInput(e.target.value)}
              className="w-full rounded-xl border p-3 font-mono text-xs leading-relaxed outline-none"
              style={{
                background: 'var(--bg-app)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            {error && (
              <p className="mt-2 text-xs" style={{ color: 'var(--accent-red)' }}>
                {error}
              </p>
            )}
          </>
        ) : (
          <textarea
            rows={8}
            readOnly
            value={currentPgn}
            className="w-full rounded-xl border p-3 font-mono text-xs leading-relaxed outline-none"
            style={{
              background: 'var(--bg-app)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        )}

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? '已复制' : tab === 'fen' ? '复制 FEN' : '复制中文 PGN'}
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3 py-1.5 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              关闭
            </button>
            {tab === 'fen' && allowImportFen && (
              <button
                type="button"
                onClick={() => void handleApply()}
                className="tactile-btn-primary rounded-xl px-4 py-1.5 text-xs font-semibold"
              >
                载入局面
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface NicknameModalProps {
  open: boolean;
  initialName: string;
  onConfirm: (name: string) => void;
  onClose: () => void;
}

export const NicknameModal: React.FC<NicknameModalProps> = ({
  open,
  initialName,
  onConfirm,
  onClose,
}) => {
  const [draft, setDraft] = useState(initialName);

  React.useEffect(() => {
    if (open) setDraft(initialName);
  }, [open, initialName]);

  if (!open) return null;

  const submit = () => {
    const clean = draft.trim();
    if (!clean) return;
    onConfirm(clean);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="surface-panel w-full max-w-sm rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">修改棋友昵称</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          maxLength={20}
          autoFocus
          placeholder="输入你在局域网大厅显示的昵称"
          className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
          style={{
            background: 'var(--bg-app)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="tactile-btn-secondary rounded-xl px-4 py-1.5 text-xs font-medium"
          >
            取消
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!draft.trim()}
            className="tactile-btn-primary rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            确定
          </button>
        </div>
      </div>
    </div>
  );
};

