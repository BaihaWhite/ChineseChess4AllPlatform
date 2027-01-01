import React from 'react';
import {
  BookOpen,
  ChevronRight,
  Lock,
  Settings,
  Swords,
  User,
  Wifi,
} from 'lucide-react';
import appIconUrl from '../assets/app-icon.png?inline';

interface HomeScreenProps {
  nickname: string;
  lanActiveMatchOpponent: string | null;
  onOpenPvpSetup: () => void;
  onOpenLanLobby: () => void;
  onOpenStudySelect: () => void;
  onOpenAiLocked: () => void;
  onOpenSettings: () => void;
  onEditNickname: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  nickname,
  lanActiveMatchOpponent,
  onOpenPvpSetup,
  onOpenLanLobby,
  onOpenStudySelect,
  onOpenAiLocked,
  onOpenSettings,
  onEditNickname,
}) => {
  return (
    <div className="animate-screen-back mx-auto flex h-full w-full max-w-[780px] flex-col items-center justify-between overflow-y-auto px-5 py-6 sm:px-8 sm:py-10">
      {/* Top Hero Medallion */}
      <header className="mt-2 flex flex-col items-center text-center sm:mt-4">
        <div
          className="relative mb-4 rounded-[22px] p-1.5"
          style={{
            background:
              'linear-gradient(155deg, rgba(224,182,108,0.65) 0%, rgba(135,91,29,0.28) 100%)',
            boxShadow:
              '0 18px 38px -12px rgba(95, 52, 16, 0.35), inset 0 1px 0 rgba(255,255,255,0.55)',
          }}
        >
          <img
            src={appIconUrl}
            alt="中国象棋"
            className="h-20 w-20 rounded-[17px] object-cover sm:h-24 sm:w-24"
          />
        </div>

        <h1 className="font-serif-xiangqi text-3xl font-bold tracking-[0.22em] sm:text-4xl">
          中国象棋
        </h1>
        <p
          className="mt-1.5 text-xs tracking-[0.16em] uppercase"
          style={{ color: 'var(--text-muted)' }}
        >
          Xiangqi Studio
        </p>
      </header>

      {/* Center Tactile Mode Grid */}
      <main className="my-6 w-full">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
          {/* 1. Local Pass-and-Play PvP */}
          <button
            type="button"
            onClick={onOpenPvpSetup}
            className="tactile-card group flex items-center justify-between rounded-2xl p-4 text-left sm:p-5"
          >
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
                style={{
                  background:
                    'linear-gradient(160deg, var(--accent-red-top) 0%, var(--accent-red-bot) 100%)',
                  boxShadow:
                    '0 4px 12px -3px rgba(184, 41, 36, 0.45), inset 0 1px 0 rgba(255,255,255,0.28)',
                }}
              >
                <Swords className="h-5 w-5" />
              </div>
              <div>
                <div className="text-base font-semibold tracking-tight">面对面对战</div>
                <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  双人棋钟 · 桌面平放 180° 对坐
                </div>
              </div>
            </div>
            <ChevronRight
              className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
              style={{ color: 'var(--text-muted)' }}
            />
          </button>

          {/* 2. Real-Time LAN Multiplayer */}
          <button
            type="button"
            onClick={onOpenLanLobby}
            className="tactile-card group flex items-center justify-between rounded-2xl p-4 text-left sm:p-5"
          >
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
                style={{
                  background:
                    'linear-gradient(160deg, var(--accent-gold-top) 0%, var(--accent-gold-bot) 100%)',
                  boxShadow:
                    '0 4px 12px -3px rgba(154, 108, 39, 0.42), inset 0 1px 0 rgba(255,255,255,0.28)',
                }}
              >
                <Wifi className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
                  <span>局域网联机</span>
                  {lanActiveMatchOpponent && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-500">
                      对局中
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {lanActiveMatchOpponent
                    ? `回到与 ${lanActiveMatchOpponent} 的房间`
                    : '自动发现棋友 · 支持 IP 直连'}
                </div>
              </div>
            </div>
            <ChevronRight
              className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
              style={{ color: 'var(--text-muted)' }}
            />
          </button>

          {/* 3. Endgame & Study Replay */}
          <button
            type="button"
            onClick={onOpenStudySelect}
            className="tactile-card group flex items-center justify-between rounded-2xl p-4 text-left sm:p-5"
          >
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
                style={{
                  background: 'linear-gradient(160deg, #2d8a72 0%, #1d6452 100%)',
                  boxShadow:
                    '0 4px 12px -3px rgba(29, 100, 82, 0.42), inset 0 1px 0 rgba(255,255,255,0.25)',
                }}
              >
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <div className="text-base font-semibold tracking-tight">残局与推演</div>
                <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  经典杀法预设 · FEN / PGN 复盘
                </div>
              </div>
            </div>
            <ChevronRight
              className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
              style={{ color: 'var(--text-muted)' }}
            />
          </button>

          {/* 4. AI Match — Cleanly Locked Placeholder */}
          <button
            type="button"
            onClick={onOpenAiLocked}
            className="tactile-card group flex items-center justify-between rounded-2xl p-4 text-left opacity-80 hover:opacity-100 sm:p-5"
          >
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                  boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.12)',
                }}
              >
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
                  <span>人机对战</span>
                  <span
                    className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    训练中
                  </span>
                </div>
                <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Xiangqi SI 4×3080 新模型筹备中
                </div>
              </div>
            </div>
            <ChevronRight
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--text-muted)' }}
            />
          </button>
        </div>
      </main>

      {/* Bottom Sculpted Identity & Settings Bar */}
      <footer className="flex w-full flex-col items-stretch justify-between gap-2.5 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onEditNickname}
          className="tactile-btn-secondary flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left sm:justify-start"
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-7 w-7 items-center justify-center rounded-full"
              style={{ background: 'var(--accent-gold-soft)', color: 'var(--accent-gold)' }}
            >
              <User className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="text-xs font-semibold leading-tight">{nickname}</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                点击修改棋友昵称
              </div>
            </div>
          </div>
          <ChevronRight className="h-3.5 w-3.5 sm:hidden" style={{ color: 'var(--text-muted)' }} />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="tactile-btn-secondary flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs font-semibold"
        >
          <span className="flex items-center gap-2">
            <Settings className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
            选项设置
          </span>
          <ChevronRight className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
        </button>
      </footer>
    </div>
  );
};
