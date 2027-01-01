import React from 'react';
import { Wdl } from '../types/protocol';

interface WdlBarProps {
  wdl: Wdl;
  scoreCp: number | null;
  mateIn: number | null;
  flipped: boolean;
  orientation: 'vertical' | 'horizontal';
}

export function formatEvalLabel(scoreCp: number | null, mateIn: number | null): string {
  if (mateIn !== null) {
    return mateIn > 0 ? `红杀${mateIn}` : `黑杀${Math.abs(mateIn)}`;
  }
  if (scoreCp === null) return '0.0';
  const pawns = scoreCp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export const WdlBar: React.FC<WdlBarProps> = ({
  wdl,
  scoreCp,
  mateIn,
  flipped,
  orientation,
}) => {
  const redPct = Math.max(2, Math.min(98, wdl.redWin * 100));
  const drawPct = Math.max(0, Math.min(96, wdl.draw * 100));
  const blackPct = Math.max(2, 100 - redPct - drawPct);
  const label = formatEvalLabel(scoreCp, mateIn);

  if (orientation === 'horizontal') {
    return (
      <div className="flex items-center gap-2.5">
        <div
          className="relative flex h-2 flex-1 overflow-hidden rounded-full"
          style={{ background: 'var(--bg-subtle)' }}
          title={`红胜 ${redPct.toFixed(0)}% · 和棋 ${drawPct.toFixed(0)}% · 黑胜 ${blackPct.toFixed(0)}%`}
        >
          <div
            className="h-full transition-all duration-500 ease-out"
            style={{ width: `${redPct}%`, background: 'var(--accent-red)' }}
          />
          <div
            className="h-full transition-all duration-500 ease-out"
            style={{ width: `${drawPct}%`, background: 'var(--text-muted)', opacity: 0.45 }}
          />
          <div
            className="h-full flex-1 transition-all duration-500 ease-out"
            style={{ background: '#262320' }}
          />
        </div>
        <span
          className="tabular-nums text-[11px] font-semibold tracking-tight"
          style={{
            color:
              (scoreCp ?? 0) > 25 || (mateIn ?? 0) > 0
                ? 'var(--accent-red)'
                : (scoreCp ?? 0) < -25 || (mateIn ?? 0) < 0
                ? 'var(--text-primary)'
                : 'var(--text-secondary)',
          }}
        >
          {label}
        </span>
      </div>
    );
  }

  // Vertical evaluation bar beside desktop board (Red at bottom when not flipped)
  const topSegment = flipped
    ? { pct: redPct, color: 'var(--accent-red)' }
    : { pct: blackPct, color: '#262320' };
  const botSegment = flipped
    ? { pct: blackPct, color: '#262320' }
    : { pct: redPct, color: 'var(--accent-red)' };

  return (
    <div className="flex h-full flex-col items-center gap-2 py-2">
      <div
        className="relative flex w-3.5 flex-1 flex-col overflow-hidden rounded-full border"
        style={{
          borderColor: 'var(--border-strong)',
          background: 'var(--bg-subtle)',
        }}
        title={`红胜 ${redPct.toFixed(0)}% · 和棋 ${drawPct.toFixed(0)}% · 黑胜 ${blackPct.toFixed(0)}%`}
      >
        <div
          className="w-full transition-all duration-500 ease-out"
          style={{ height: `${topSegment.pct}%`, background: topSegment.color }}
        />
        <div
          className="w-full transition-all duration-500 ease-out"
          style={{ height: `${drawPct}%`, background: 'var(--text-muted)', opacity: 0.42 }}
        />
        <div
          className="w-full flex-1 transition-all duration-500 ease-out"
          style={{ background: botSegment.color }}
        />
        {/* Midpoint tick */}
        <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-white/60" />
      </div>
      <span
        className="tabular-nums text-[11px] font-semibold"
        style={{
          color:
            (scoreCp ?? 0) > 25 || (mateIn ?? 0) > 0
              ? 'var(--accent-red)'
              : 'var(--text-secondary)',
        }}
      >
        {label}
      </span>
    </div>
  );
};
