export type Side = 'red' | 'black';
export type SidePreference = 'red' | 'black' | 'random';

export type PieceType =
  | 'king'
  | 'advisor'
  | 'elephant'
  | 'horse'
  | 'chariot'
  | 'cannon'
  | 'pawn';

export interface PieceDto {
  pieceType: PieceType;
  side: Side;
}

export interface MoveDto {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  iccs: string;
}

export interface TimeControl {
  initialSecs: number;
  incrementSecs: number;
}

export interface TimePreset {
  id: string;
  label: string;
  shortLabel: string;
  control: TimeControl;
}

export const TIME_PRESETS: TimePreset[] = [
  { id: 'unlimited', label: '不限时间', shortLabel: '无限', control: { initialSecs: 0, incrementSecs: 0 } },
  { id: 'blitz5', label: '快棋 5分+3秒', shortLabel: '5+3', control: { initialSecs: 300, incrementSecs: 3 } },
  { id: 'rapid10', label: '包干 10分+5秒', shortLabel: '10+5', control: { initialSecs: 600, incrementSecs: 5 } },
  { id: 'classic20', label: '慢棋 20分', shortLabel: '20分', control: { initialSecs: 1200, incrementSecs: 0 } },
];

export type GameStatus =
  | { type: 'ongoing' }
  | { type: 'redWin'; reason: string }
  | { type: 'blackWin'; reason: string }
  | { type: 'draw'; reason: string };

export interface MoveHistoryEntry {
  ply: number;
  side: Side;
  mv: MoveDto;
  chinese: string;
  captured: PieceDto | null;
  fenAfter: string;
  wdl: { redWin: number; draw: number; blackWin: number } | null;
  scoreCp: number | null;
}

export interface BoardSnapshot {
  board: (PieceDto | null)[][];
  fen: string;
  turn: Side;
  status: GameStatus;
  inCheck: boolean;
  lastMove: MoveDto | null;
  legalMoves: MoveDto[];
  history: MoveHistoryEntry[];
  halfmoveClock: number;
  fullmoveNumber: number;
  canUndo: boolean;
}

export interface LanPeer {
  peerId: string;
  name: string;
  ip: string;
  tcpPort: number;
  lastSeenMs: number;
  inMatch: boolean;
}

export interface LanInvite {
  inviteId: string;
  fromPeerId: string;
  fromName: string;
  fromIp: string;
  fromPort: number;
  inviterSide: SidePreference;
  timeControl: TimeControl;
}

export interface LanMatchInfo {
  matchId: string;
  opponentName: string;
  opponentIp: string;
  mySide: Side;
  timeControl: TimeControl;
}

export interface LanStateSnapshot {
  running: boolean;
  peerId: string;
  nickname: string;
  localIp: string;
  tcpPort: number;
  peers: LanPeer[];
  activeMatch: LanMatchInfo | null;
  pendingOutgoingTo: string | null;
  pendingIncoming: LanInvite | null;
}

export type LanEvent =
  | { event: 'peersUpdated'; peers: LanPeer[] }
  | { event: 'inviteReceived'; invite: LanInvite }
  | { event: 'inviteRejected'; byName: string; reason: string }
  | { event: 'matchStarted'; matchInfo: LanMatchInfo }
  | {
      event: 'opponentMove';
      fromRow: number;
      fromCol: number;
      toRow: number;
      toCol: number;
      ply: number;
      remainingMs: number | null;
    }
  | { event: 'undoRequested'; byName: string }
  | { event: 'undoResolved'; accepted: boolean }
  | { event: 'drawOffered'; byName: string }
  | { event: 'drawResolved'; accepted: boolean }
  | { event: 'opponentResigned'; byName: string }
  | { event: 'rematchRequested'; byName: string }
  | { event: 'rematchResolved'; accepted: boolean; newMySide: Side | null }
  | { event: 'chatReceived'; fromName: string; text: string; timestampMs: number }
  | { event: 'peerDisconnected'; reason: string }
  | { event: 'error'; message: string };

export interface ChatMessage {
  id: string;
  fromName: string;
  isMine: boolean;
  text: string;
  timestampMs: number;
}

export type GameMode = 'vsHuman' | 'lan' | 'study';
export type ScreenId =
  | 'home'
  | 'pvpSetup'
  | 'lanLobby'
  | 'studySelect'
  | 'play'
  | 'settings';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface StudyPreset {
  id: string;
  title: string;
  subtitle: string;
  fen: string;
}

export const STUDY_PRESETS: StudyPreset[] = [
  {
    id: 'standard',
    title: '标准开局',
    subtitle: '红方先行 · 完整 32 子',
    fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
  },
  {
    id: 'horse_cannon',
    title: '马后炮杀局',
    subtitle: '经典基础杀法练习',
    fen: '4k4/9/4N4/9/9/9/9/4C4/9/4K4 w - - 0 1',
  },
  {
    id: 'iron_bolt',
    title: '铁门栓杀法',
    subtitle: '中炮镇中 + 车炮破城',
    fen: '3ak4/4a4/9/9/9/9/3R5/4C4/9/4K4 w - - 0 1',
  },
  {
    id: 'chariot_vs_advisors',
    title: '单车破双士',
    subtitle: '实用必胜残局基本功',
    fen: '3ak4/4a4/9/9/9/9/9/9/2R6/4K4 w - - 0 1',
  },
  {
    id: 'double_chariot',
    title: '双车错杀',
    subtitle: '双车交替将军入局',
    fen: '4k4/4a4/3a5/9/9/9/9/1R7/2R6/4K4 w - - 0 1',
  },
];

export const QUICK_CHAT_PHRASES = [
  '请指教！',
  '好棋！',
  '稍等一下',
  '承让了',
  '再来一局？',
];

export const PIECE_GLYPHS: Record<Side, Record<PieceType, string>> = {
  red: {
    king: '帅',
    advisor: '仕',
    elephant: '相',
    horse: '马',
    chariot: '车',
    cannon: '炮',
    pawn: '兵',
  },
  black: {
    king: '将',
    advisor: '士',
    elephant: '象',
    horse: '马',
    chariot: '车',
    cannon: '炮',
    pawn: '卒',
  },
};
