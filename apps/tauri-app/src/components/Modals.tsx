import React, { useState } from 'react';
import { Check, Copy, Cpu, Loader2, Server, X } from 'lucide-react';
import {
  EngineRuntimeStatus,
  EngineTarget,
  RemoteSiConnectionInfo,
} from '../types/protocol';

interface EngineModalProps {
  open: boolean;
  engineTarget: EngineTarget;
  localStatus: EngineRuntimeStatus;
  remoteSi: RemoteSiConnectionInfo;
  isTauri: boolean;
  onClose: () => void;
  onSelectTarget: (target: EngineTarget) => void;
  onTestRemote: (url: string) => Promise<void>;
}

export const EngineModal: React.FC<EngineModalProps> = ({
  open,
  engineTarget,
  localStatus,
  remoteSi,
  isTauri,
  onClose,
  onSelectTarget,
  onTestRemote,
}) => {
  const [urlInput, setUrlInput] = useState(remoteSi.url);
  const [testing, setTesting] = useState(false);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    try {
      await onTestRemote(urlInput.trim());
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="surface-panel w-full max-w-md rounded-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">引擎与算力配置</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              无缝切换本地离线 NNUE 与 4×RTX 3080 远程超级智能
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Option 1: Local CPU NNUE */}
          <button
            type="button"
            onClick={() => onSelectTarget('local')}
            className="w-full rounded-xl border p-3.5 text-left transition-all"
            style={{
              background:
                engineTarget === 'local' ? 'var(--accent-gold-soft)' : 'var(--bg-app)',
              borderColor:
                engineTarget === 'local' ? 'var(--accent-gold)' : 'var(--border-hairline)',
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
                <span className="text-sm font-semibold">本地端侧引擎（xiangqi-nnue）</span>
              </div>
              {engineTarget === 'local' && (
                <span
                  className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--accent-gold)',
                  }}
                >
                  使用中
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {isTauri
                ? `Rust 原生运行 · ${localStatus.threads} 线程 · ${
                    localStatus.nnueLoaded ? 'HalfKP NNUE 已加载' : 'HCE 回退模式'
                  } · 开局库 ${localStatus.openingBookEntries.toLocaleString()} 局面`
                : '当前为浏览器预览模式（桌面/Android Tauri 构建将自动直连 Rust 原生 NNUE 引擎）'}
            </p>
          </button>

          {/* Option 2: Remote 4x3080 SI */}
          <div
            className="rounded-xl border p-3.5 transition-all"
            style={{
              background:
                engineTarget === 'remoteSi' ? 'var(--accent-red-soft)' : 'var(--bg-app)',
              borderColor:
                engineTarget === 'remoteSi' ? 'var(--accent-red)' : 'var(--border-hairline)',
            }}
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => onSelectTarget('remoteSi')}
                className="flex items-center gap-2 text-left"
              >
                <Server className="h-4 w-4" style={{ color: 'var(--accent-red)' }} />
                <span className="text-sm font-semibold">远程 GPU 超级智能（xiangqi-si）</span>
              </button>
              {engineTarget === 'remoteSi' && (
                <span
                  className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--accent-red)',
                  }}
                >
                  使用中
                </span>
              )}
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              通过 WebSocket 协议直连 4×RTX 3080（MCTS + Transformer / ResNet+GP），支持实时 WDL 与 MultiPV 流式推送。
            </p>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="ws://192.168.1.100:8765/ws"
                className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:ring-1"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !urlInput.trim()}
                className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/5"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                {testing && <Loader2 className="h-3 w-3 animate-spin" />}
                测速连接
              </button>
            </div>

            {remoteSi.connected ? (
              <div className="mt-2.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                已连接 · {remoteSi.modelName} · 延迟 {remoteSi.latencyMs}ms
                {remoteSi.gpuDevices.length > 0 && ` · ${remoteSi.gpuDevices.join(', ')}`}
              </div>
            ) : remoteSi.error ? (
              <div
                className="mt-2.5 rounded-lg px-2.5 py-1.5 text-[11px]"
                style={{
                  background: 'var(--accent-red-soft)',
                  color: 'var(--accent-red)',
                }}
              >
                {remoteSi.error}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

interface FenModalProps {
  open: boolean;
  currentFen: string;
  onClose: () => void;
  onLoadFen: (fen: string) => Promise<void>;
}

export const FenModal: React.FC<FenModalProps> = ({
  open,
  currentFen,
  onClose,
  onLoadFen,
}) => {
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
      await navigator.clipboard.writeText(currentFen);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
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
          <h2 className="text-base font-semibold">FEN 局面导入 / 导出</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <textarea
          rows={3}
          value={fenInput}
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

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制当前 FEN' : '复制当前 FEN'}
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="rounded-lg px-4 py-1.5 text-xs font-semibold text-white"
              style={{ background: 'var(--accent-red)' }}
            >
              载入局面
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
