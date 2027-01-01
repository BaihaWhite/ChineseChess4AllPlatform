export type Side = 'red' | 'black';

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

export interface Wdl {
  redWin: number;
  draw: number;
  blackWin: number;
}

export type EngineKind = 'localNnue' | 'remoteSi' | 'openingBook' | 'ucciExternal';

export interface MultiPvLine {
  multipv: number;
  scoreCp: number | null;
  mateIn: number | null;
  wdl: Wdl;
  pv: string[];
  pvChinese: string[];
}

export interface SearchInfo {
  depth: number;
  seldepth: number;
  nodes: number;
  nps: number;
  timeMs: number;
  scoreCp: number | null;
  mateIn: number | null;
  wdl: Wdl;
  bestMove: MoveDto | null;
  pv: string[];
  pvChinese: string[];
  multipvLines: MultiPvLine[];
  egtbHit: boolean;
  engineKind: EngineKind;
  modelName: string | null;
  isFinal: boolean;
}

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
  wdl: Wdl | null;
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

export interface SearchRequest {
  fen: string;
  historyHashes: number[];
  depth: number;
  timeMs: number;
  multipv: number;
  useBook: boolean;
  randomMoveChance: number;
  bookRandomChance: number;
  threads: number | null;
}

export interface EngineRuntimeStatus {
  nnueLoaded: boolean;
  openingBookEntries: number;
  threads: number;
}

export type GameMode = 'vsAi' | 'vsHuman' | 'analysis';
export type ThemeMode = 'system' | 'light' | 'dark';
export type EngineTarget = 'local' | 'remoteSi';

export interface DifficultyConfig {
  id: 'beginner' | 'intermediate' | 'advanced' | 'master';
  label: string;
  subtitle: string;
  depth: number;
  timeMs: number;
  bookRandomChance: number;
  randomMoveChance: number;
}

export const DIFFICULTIES: DifficultyConfig[] = [
  {
    id: 'beginner',
    label: '初窥',
    subtitle: '轻松入门',
    depth: 3,
    timeMs: 800,
    bookRandomChance: 0.3,
    randomMoveChance: 0.08,
  },
  {
    id: 'intermediate',
    label: '娴熟',
    subtitle: '均衡对弈',
    depth: 6,
    timeMs: 2200,
    bookRandomChance: 0.1,
    randomMoveChance: 0,
  },
  {
    id: 'advanced',
    label: '凌云',
    subtitle: '深度算路',
    depth: 9,
    timeMs: 6000,
    bookRandomChance: 0,
    randomMoveChance: 0,
  },
  {
    id: 'master',
    label: '国手',
    subtitle: '全力以赴',
    depth: 16,
    timeMs: 15000,
    bookRandomChance: 0,
    randomMoveChance: 0,
  },
];

export interface RemoteSiConnectionInfo {
  url: string;
  connected: boolean;
  modelName: string | null;
  gpuDevices: string[];
  latencyMs: number | null;
  error: string | null;
}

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
