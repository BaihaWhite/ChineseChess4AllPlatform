import React, { useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Send,
  User,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  LanStateSnapshot,
  SidePreference,
  TIME_PRESETS,
  TimeControl,
} from '../types/protocol';

interface LanLobbyProps {
  lanState: LanStateSnapshot;
  isTauri: boolean;
  nickname: string;
  selectedSidePref: SidePreference;
  selectedTimeControl: TimeControl;
  onNicknameSave: (name: string) => Promise<void>;
  onSidePrefChange: (pref: SidePreference) => void;
  onTimeControlChange: (tc: TimeControl) => void;
  onRefresh: () => Promise<void>;
  onSendInvite: (ip: string, port: number) => Promise<void>;
  onCancelInvite: () => Promise<void>;
}

export const LanLobby: React.FC<LanLobbyProps> = ({
  lanState,
  isTauri,
  nickname,
  selectedSidePref,
  selectedTimeControl,
  onNicknameSave,
  onSidePrefChange,
  onTimeControlChange,
  onRefresh,
  onSendInvite,
  onCancelInvite,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(nickname);
  const [manualAddr, setManualAddr] = useState('');
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [invitingKey, setInvitingKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const myEndpoint = `${lanState.localIp}:${lanState.tcpPort}`;

  const handleCopyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(myEndpoint);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSaveName = async () => {
    const clean = nameDraft.trim();
    if (!clean) return;
    await onNicknameSave(clean);
    setEditingName(false);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      window.setTimeout(() => setRefreshing(false), 400);
    }
  };

  const handleDirectInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualAddr.trim();
    const [ip, portStr] = raw.split(':');
    const port = Number(portStr);
    if (!ip || !port || Number.isNaN(port)) return;
    setInvitingKey('manual');
    try {
      await onSendInvite(ip, port);
    } finally {
      setInvitingKey(null);
    }
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col gap-4 overflow-y-auto px-1 py-1">
      {/* Top Identity & Room Card */}
      <section className="surface-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
              style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-red)' }}
            >
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                {editingName ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void handleSaveName()}
                      maxLength={20}
                      autoFocus
                      className="w-36 rounded-lg border px-2 py-0.5 text-sm font-medium outline-none"
                      style={{
                        background: 'var(--bg-app)',
                        borderColor: 'var(--border-strong)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveName()}
                      className="rounded-lg px-2.5 py-1 text-xs font-medium text-white"
                      style={{ background: 'var(--accent-red)' }}
                    >
                      保存
                    </button>
                  </div>
                ) : (
                  <>
                    <h2 className="text-base font-semibold">{nickname}</h2>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(nickname);
                        setEditingName(true);
                      }}
                      className="rounded-md px-1.5 py-0.5 text-[11px] transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      改名
                    </button>
                  </>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {lanState.running ? '在线监听中' : '未启动'}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span className="font-mono tabular-nums">本机地址：{myEndpoint}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyEndpoint()}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ color: 'var(--accent-gold)' }}
                >
                  {copiedAddr ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedAddr ? '已复制' : '复制地址'}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            重新扫描局域网
          </button>
        </div>

        {!isTauri && (
          <div
            className="mt-3 rounded-xl px-3 py-2 text-xs"
            style={{ background: 'var(--accent-gold-soft)', color: 'var(--accent-gold)' }}
          >
            提示：当前为浏览器预览模式，支持在<strong>同一浏览器再打开一个新标签页</strong>直接互相发现并体验完整实时联机；在 Tauri 桌面/Android 端将使用真实 UDP 广播 + TCP 长连接。
          </div>
        )}
      </section>

      {/* Match Preferences (Side & Time Control for outgoing invites) */}
      <section className="surface-panel rounded-2xl p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              发起挑战时的执棋偏好
            </div>
            <div
              className="grid grid-cols-3 gap-1 rounded-xl p-1"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {(
                [
                  ['red', '执红先行'],
                  ['black', '执黑后行'],
                  ['random', '随机分配'],
                ] as [SidePreference, string][]
              ).map(([pref, label]) => {
                const active = selectedSidePref === pref;
                return (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => onSidePrefChange(pref)}
                    className="rounded-lg py-1.5 text-xs font-medium transition-all"
                    style={{
                      background: active ? 'var(--bg-elevated)' : 'transparent',
                      color: active
                        ? pref === 'red'
                          ? 'var(--accent-red)'
                          : 'var(--text-primary)'
                        : 'var(--text-secondary)',
                      boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              局时与加秒规则
            </div>
            <div
              className="grid grid-cols-4 gap-1 rounded-xl p-1"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {TIME_PRESETS.map((preset) => {
                const active =
                  preset.control.initialSecs === selectedTimeControl.initialSecs &&
                  preset.control.incrementSecs === selectedTimeControl.incrementSecs;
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
        </div>
      </section>

      {/* Pending Outgoing Invite Banner */}
      {lanState.pendingOutgoingTo && (
        <div
          className="surface-panel flex items-center justify-between rounded-2xl border px-4 py-3"
          style={{ borderColor: 'var(--accent-gold)' }}
        >
          <div className="flex items-center gap-2.5 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent-gold)' }} />
            <span>
              已向 <strong>{lanState.pendingOutgoingTo}</strong> 发送对战邀请，等待对方应战...
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onCancelInvite()}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium"
            style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-red)' }}
          >
            <X className="h-3.5 w-3.5" />
            取消
          </button>
        </div>
      )}

      {/* Discovered Peers + Manual IP Direct Connect */}
      <div className="grid flex-1 gap-4 lg:grid-cols-[1.45fr_1fr]">
        {/* Discovered Peers */}
        <section className="surface-panel flex flex-col rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4" style={{ color: 'var(--accent-gold)' }} />
              <h3 className="text-sm font-semibold">
                局域网在线棋友 ({lanState.peers.length})
              </h3>
            </div>
            <span className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <Radio className="h-3 w-3" />
              自动广播发现
            </span>
          </div>

          {lanState.peers.length === 0 ? (
            <div
              className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed px-4 py-10 text-center"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <User className="mb-2 h-7 w-7 opacity-35" />
              <p className="text-sm font-medium">暂未发现同网段在线棋友</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                请确认双方处于同一 Wi-Fi / 局域网且已打开「局域网联机」页面；若路由器禁用广播，可直接使用右侧手动 IP 直连。
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {lanState.peers.map((peer) => {
                const key = `${peer.ip}:${peer.tcpPort}`;
                const busy = peer.inMatch || lanState.pendingOutgoingTo !== null;
                return (
                  <div
                    key={peer.peerId}
                    className="flex items-center justify-between rounded-xl border px-3.5 py-2.5 transition-colors"
                    style={{
                      background: 'var(--bg-app)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">{peer.name}</span>
                        {peer.inMatch && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                          >
                            对局中
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {peer.ip}:{peer.tcpPort}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || invitingKey === key}
                      onClick={async () => {
                        setInvitingKey(key);
                        try {
                          await onSendInvite(peer.ip, peer.tcpPort);
                        } finally {
                          setInvitingKey(null);
                        }
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-35"
                      style={{ background: 'var(--accent-red)' }}
                    >
                      {invitingKey === key ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3 fill-current" />
                      )}
                      发起挑战
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Direct IP:Port Connect */}
        <section className="surface-panel flex flex-col justify-between rounded-2xl p-4 sm:p-5">
          <div>
            <h3 className="text-sm font-semibold">手动 IP 直连</h3>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              当校园网、企业 Wi-Fi 或手机热点屏蔽 UDP 局域网广播时，直接输入对方顶部显示的 <code className="font-mono">IP:端口</code> 即可秒连。
            </p>

            <form onSubmit={(e) => void handleDirectInvite(e)} className="mt-4 space-y-2.5">
              <input
                type="text"
                value={manualAddr}
                onChange={(e) => setManualAddr(e.target.value)}
                placeholder="例如 192.168.1.25:54321"
                className="w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none"
                style={{
                  background: 'var(--bg-app)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={
                  !manualAddr.includes(':') ||
                  lanState.pendingOutgoingTo !== null ||
                  invitingKey === 'manual'
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                style={{ background: 'var(--accent-gold)' }}
              >
                {invitingKey === 'manual' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                直连并邀请对战
              </button>
            </form>
          </div>

          <div
            className="mt-4 rounded-xl p-3 text-[11px] leading-relaxed"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
          >
            支持实时双向 TCP 帧同步：毫秒级落子同步、在线悔棋协商、提议和棋、认输、快捷对局短语与断线感知。
          </div>
        </section>
      </div>
    </div>
  );
};
