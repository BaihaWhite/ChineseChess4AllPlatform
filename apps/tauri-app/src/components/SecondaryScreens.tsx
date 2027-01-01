import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  Clock,
  Eye,
  FileCode2,
  Keyboard,
  Monitor,
  Moon,
  Play,
  RotateCw,
  Sun,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  STUDY_PRESETS,
  StudyPreset,
  TIME_PRESETS,
  ThemeMode,
  TimeControl,
} from '../types/protocol';

/* -------------------------------------------------------------------------- */
/* Shared Secondary Screen Top Navigation Header                              */
/* -------------------------------------------------------------------------- */

interface SubScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
}

export const SubScreenHeader: React.FC<SubScreenHeaderProps> = ({
  title,
  subtitle,
  onBack,
  rightSlot,
}) => {
  return (
    <header
      className="flex shrink-0 items-center justify-between gap-3 border-b px-3.5 py-2.5 sm:px-5"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="tactile-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回
        </button>
        <div>
          <h2 className="text-sm font-semibold leading-tight sm:text-base">{title}</h2>
          {subtitle && (
            <p className="text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
    </header>
  );
};

/* -------------------------------------------------------------------------- */
/* Secondary Screen 1: Local Pass-and-Play PvP Setup                          */
/* -------------------------------------------------------------------------- */

interface PvpSetupScreenProps {
  timeControl: TimeControl;
  faceToFacePieces: boolean;
  onTimeControlChange: (tc: TimeControl) => void;
  onToggleFaceToFace: () => void;
  onStartMatch: () => void;
  onBack: () => void;
}

export const PvpSetupScreen: React.FC<PvpSetupScreenProps> = ({
  timeControl,
  faceToFacePieces,
  onTimeControlChange,
  onToggleFaceToFace,
  onStartMatch,
  onBack,
}) => {
  return (
    <div className="animate-screen-forward flex h-full flex-col overflow-hidden">
      <SubScreenHeader
        title="面对面对战"
        subtitle="配置双人棋钟与桌面视角后开始对弈"
        onBack={onBack}
      />

      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-5 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
        <div className="space-y-5">
          {/* Time Control Selection */}
          <section className="surface-panel rounded-2xl p-5">
            <div className="mb-3 flex items-center gap-2">
              <Clock className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
              <h3 className="text-sm font-semibold">棋钟与计时规则</h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {TIME_PRESETS.map((preset) => {
                const active =
                  preset.control.initialSecs === timeControl.initialSecs &&
                  preset.control.incrementSecs === timeControl.incrementSecs;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onTimeControlChange(preset.control)}
                    className="tactile-card flex flex-col items-center rounded-xl px-3 py-3 text-center"
                    style={{
                      borderColor: active ? 'var(--accent-red)' : undefined,
                      background: active ? 'var(--accent-red-soft)' : undefined,
                    }}
                  >
                    <span
                      className="text-sm font-bold"
                      style={{ color: active ? 'var(--accent-red)' : 'var(--text-primary)' }}
                    >
                      {preset.shortLabel}
                    </span>
                    <span className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Tabletop Face-to-Face Orientation */}
          <section className="surface-panel rounded-2xl p-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    background: faceToFacePieces
                      ? 'var(--accent-gold-soft)'
                      : 'var(--bg-subtle)',
                    color: faceToFacePieces ? 'var(--accent-gold)' : 'var(--text-muted)',
                  }}
                >
                  <RotateCw className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">桌面平放对坐模式（180°）</h3>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    把手机或平板平放在桌上时开启此项，黑方棋子字面自动旋转 180°，双方都能正向清晰读子。
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleFaceToFace}
                className="relative h-7 w-12 shrink-0 rounded-full transition-colors"
                style={{
                  background: faceToFacePieces ? 'var(--accent-gold)' : 'var(--bg-subtle)',
                  boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.2)',
                }}
                aria-pressed={faceToFacePieces}
              >
                <span
                  className="absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-transform"
                  style={{
                    transform: faceToFacePieces ? 'translateX(20px)' : 'translateX(0)',
                  }}
                />
              </button>
            </div>
          </section>
        </div>

        {/* Big Sculpted Launch Button */}
        <div className="pb-2">
          <button
            type="button"
            onClick={onStartMatch}
            className="tactile-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-bold tracking-wider"
          >
            <Play className="h-4 w-4 fill-current" />
            开始对弈
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Secondary Screen 2: Endgame & Study Selection                              */
/* -------------------------------------------------------------------------- */

interface StudySelectScreenProps {
  onSelectPreset: (preset: StudyPreset) => void;
  onLoadCustomFen: (fen: string) => Promise<void>;
  onBack: () => void;
}

export const StudySelectScreen: React.FC<StudySelectScreenProps> = ({
  onSelectPreset,
  onLoadCustomFen,
  onBack,
}) => {
  const [fenDraft, setFenDraft] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);

  const handleLoad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fenDraft.trim()) return;
    try {
      setFenError(null);
      await onLoadCustomFen(fenDraft.trim());
    } catch (err) {
      setFenError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="animate-screen-forward flex h-full flex-col overflow-hidden">
      <SubScreenHeader
        title="残局与推演"
        subtitle="选择经典杀法练习，或导入自定义 FEN 自由摆局"
        onBack={onBack}
      />

      <div className="mx-auto w-full max-w-3xl flex-1 space-y-5 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
        <section>
          <div className="mb-3 flex items-center gap-2 px-1">
            <BookMarked className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
            <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-secondary)' }}>
              精选局面预设
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {STUDY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="tactile-card flex items-center justify-between rounded-2xl p-4 text-left"
              >
                <div>
                  <div className="text-sm font-semibold">{preset.title}</div>
                  <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {preset.subtitle}
                  </div>
                </div>
                <span
                  className="rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  style={{ background: 'var(--accent-gold-soft)', color: 'var(--accent-gold)' }}
                >
                  进入
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="surface-panel rounded-2xl p-5">
          <div className="mb-2 flex items-center gap-2">
            <FileCode2 className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
            <h3 className="text-sm font-semibold">自定义 FEN 局面直达</h3>
          </div>
          <p className="mb-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
            粘贴任意标准中国象棋 FEN 字符串，直接进入双边自由推演与中文棋谱记录。
          </p>
          <form onSubmit={(e) => void handleLoad(e)} className="space-y-3">
            <textarea
              rows={2}
              value={fenDraft}
              onChange={(e) => setFenDraft(e.target.value)}
              placeholder="例如：3ak4/4a4/9/9/9/9/3R5/4C4/9/4K4 w - - 0 1"
              className="w-full rounded-xl border p-3 font-mono text-xs outline-none"
              style={{
                background: 'var(--bg-app)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            {fenError && (
              <p className="text-xs" style={{ color: 'var(--accent-red)' }}>
                {fenError}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!fenDraft.trim()}
                className="tactile-btn-gold rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-40"
              >
                载入并开始推演
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Secondary Screen 3: Dedicated Options & Preferences Screen                 */
/* -------------------------------------------------------------------------- */

interface SettingsScreenProps {
  themeMode: ThemeMode;
  soundEnabled: boolean;
  showCoords: boolean;
  faceToFacePieces: boolean;
  timeControl: TimeControl;
  nickname: string;
  onThemeChange: (mode: ThemeMode) => void;
  onToggleSound: () => void;
  onToggleCoords: () => void;
  onToggleFaceToFace: () => void;
  onTimeControlChange: (tc: TimeControl) => void;
  onNicknameChange: (name: string) => void;
  onBack: () => void;
}

function SettingSwitchRow({
  icon,
  title,
  desc,
  checked,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ background: 'var(--bg-subtle)', color: 'var(--accent-gold)' }}
        >
          {icon}
        </div>
        <div>
          <div className="text-sm font-medium">{title}</div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {desc}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggle}
        className="relative h-7 w-12 shrink-0 rounded-full transition-colors"
        style={{
          background: checked ? 'var(--accent-red)' : 'var(--bg-subtle)',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.2)',
        }}
        aria-pressed={checked}
      >
        <span
          className="absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-transform"
          style={{ transform: checked ? 'translateX(20px)' : 'translateX(0)' }}
        />
      </button>
    </div>
  );
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  themeMode,
  soundEnabled,
  showCoords,
  faceToFacePieces,
  timeControl,
  nickname,
  onThemeChange,
  onToggleSound,
  onToggleCoords,
  onToggleFaceToFace,
  onTimeControlChange,
  onNicknameChange,
  onBack,
}) => {
  const [nameDraft, setNameDraft] = useState(nickname);
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    setNameDraft(nickname);
  }, [nickname]);

  const handleSaveNick = () => {
    const clean = nameDraft.trim();
    if (!clean) return;
    onNicknameChange(clean);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1500);
  };

  return (
    <div className="animate-screen-forward flex h-full flex-col overflow-hidden">
      <SubScreenHeader
        title="选项设置"
        subtitle="外观主题、棋盘手感、声音反馈与默认对局规则"
        onBack={onBack}
      />

      <div className="mx-auto w-full max-w-2xl flex-1 space-y-5 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
        {/* Appearance */}
        <section className="surface-panel rounded-2xl p-5">
          <h3
            className="mb-3 text-xs font-semibold tracking-wider uppercase"
            style={{ color: 'var(--text-secondary)' }}
          >
            外观与视觉
          </h3>

          <div className="mb-4 grid grid-cols-3 gap-2">
            {(
              [
                ['system', '跟随系统', Monitor],
                ['light', '宣纸浅色', Sun],
                ['dark', '墨韵深色', Moon],
              ] as const
            ).map(([val, label, Icon]) => {
              const active = themeMode === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => onThemeChange(val)}
                  className="tactile-card flex flex-col items-center gap-1.5 rounded-xl py-3 text-xs font-semibold"
                  style={{
                    borderColor: active ? 'var(--accent-gold)' : undefined,
                    background: active ? 'var(--accent-gold-soft)' : undefined,
                    color: active ? 'var(--accent-gold)' : 'var(--text-primary)',
                  }}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            <SettingSwitchRow
              icon={<Eye className="h-4 w-4" />}
              title="显示棋盘纵线坐标"
              desc="在棋盘上下边缘展示红方「九～一」与黑方「1～9」刻度"
              checked={showCoords}
              onToggle={onToggleCoords}
            />
          </div>
        </section>

        {/* Audio & Tabletop Ergonomics */}
        <section className="surface-panel rounded-2xl p-5">
          <h3
            className="mb-3 text-xs font-semibold tracking-wider uppercase"
            style={{ color: 'var(--text-secondary)' }}
          >
            视听与手感
          </h3>
          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            <SettingSwitchRow
              icon={soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              title="木质落子与将军音效"
              desc="选子轻敲、落子脆响、吃子重击与将军提示音"
              checked={soundEnabled}
              onToggle={onToggleSound}
            />
            <SettingSwitchRow
              icon={<RotateCw className="h-4 w-4" />}
              title="面对面默认开启 180° 对坐模式"
              desc="平放手机/平板双人对弈时，上方棋子字面自动朝向对面"
              checked={faceToFacePieces}
              onToggle={onToggleFaceToFace}
            />
          </div>
        </section>

        {/* Identity & Default Clock */}
        <section className="surface-panel space-y-4 rounded-2xl p-5">
          <h3
            className="text-xs font-semibold tracking-wider uppercase"
            style={{ color: 'var(--text-secondary)' }}
          >
            棋友名片与默认棋钟
          </h3>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2 rounded-xl border px-3 py-2" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-strong)' }}>
              <User className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveNick()}
                maxLength={20}
                placeholder="输入局域网联机昵称"
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveNick}
              className="tactile-btn-secondary rounded-xl px-4 py-2 text-xs font-semibold"
            >
              {savedFlag ? '已保存' : '保存昵称'}
            </button>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              默认双人棋钟档位
            </div>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl p-1" style={{ background: 'var(--bg-subtle)' }}>
              {TIME_PRESETS.map((preset) => {
                const active =
                  preset.control.initialSecs === timeControl.initialSecs &&
                  preset.control.incrementSecs === timeControl.incrementSecs;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onTimeControlChange(preset.control)}
                    className="rounded-lg py-1.5 text-xs font-medium transition-all"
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
          </div>
        </section>

        {/* Shortcuts & About */}
        <section className="surface-panel rounded-2xl p-5">
          <div className="mb-3 flex items-center gap-2">
            <Keyboard className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
            <h3 className="text-xs font-semibold tracking-wider uppercase" style={{ color: 'var(--text-secondary)' }}>
              桌面快捷键与关于
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              ['Ctrl / ⌘ + Z', '悔棋'],
              ['Ctrl / ⌘ + N', '新局'],
              ['F', '翻转棋盘'],
              ['← / →', '棋谱前后复盘'],
              ['Esc', '返回上一级'],
            ].map(([k, desc]) => (
              <div
                key={k}
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5"
                style={{ background: 'var(--bg-app)' }}
              >
                <span style={{ color: 'var(--text-secondary)' }}>{desc}</span>
                <kbd className="font-mono text-[11px] font-semibold">{k}</kbd>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Xiangqi Studio v2.0.0-alpha.3 · Tauri v2 + React + Rust u128 Core & Async LAN
          </p>
        </section>
      </div>
    </div>
  );
};
