/**
 * Lightweight standalone browser fallback rules & heuristic engine.
 * Only used when previewing `npm run dev` outside the Tauri v2 native runtime.
 * Inside Tauri Desktop/Android, all rules and NNUE search run directly in Rust (`xiangqi-core` + `xiangqi-nnue`).
 */

import {
  BoardSnapshot,
  GameStatus,
  MoveDto,
  MoveHistoryEntry,
  PIECE_GLYPHS,
  PieceDto,
  PieceType,
  SearchInfo,
  SearchRequest,
  Side,
  Wdl,
} from '../types/protocol';

export const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

const RED_FILES = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const RED_STEPS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const PIECE_VAL: Record<PieceType, number> = {
  king: 10000,
  chariot: 600,
  cannon: 285,
  horse: 270,
  elephant: 120,
  advisor: 120,
  pawn: 65,
};

function opp(side: Side): Side {
  return side === 'red' ? 'black' : 'red';
}

export function toIccs(fr: number, fc: number, tr: number, tc: number): string {
  return (
    String.fromCharCode(97 + fc) +
    String(9 - fr) +
    String.fromCharCode(97 + tc) +
    String(9 - tr)
  );
}

export function parseFenBoard(fen: string): {
  board: (PieceDto | null)[][];
  turn: Side;
  halfmove: number;
  fullmove: number;
} {
  const parts = fen.trim().split(/\s+/);
  const rows = parts[0].split('/');
  if (rows.length !== 10) {
    throw new Error('FEN 格式无效：应包含 10 行');
  }
  const board: (PieceDto | null)[][] = [];
  for (let r = 0; r < 10; r++) {
    const row: (PieceDto | null)[] = [];
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '9') {
        const n = Number(ch);
        for (let k = 0; k < n; k++) row.push(null);
      } else {
        const side: Side = ch === ch.toUpperCase() ? 'red' : 'black';
        const lower = ch.toLowerCase();
        const map: Record<string, PieceType> = {
          k: 'king',
          a: 'advisor',
          b: 'elephant',
          e: 'elephant',
          n: 'horse',
          h: 'horse',
          r: 'chariot',
          c: 'cannon',
          p: 'pawn',
        };
        const pieceType = map[lower];
        if (!pieceType) throw new Error(`未知棋子字符: ${ch}`);
        row.push({ pieceType, side });
      }
    }
    if (row.length !== 9) throw new Error(`第 ${r + 1} 行列数不为 9`);
    board.push(row);
  }
  const turn: Side = parts[1] === 'b' || parts[1] === 'B' ? 'black' : 'red';
  const halfmove = Number(parts[4] ?? 0) || 0;
  const fullmove = Math.max(1, Number(parts[5] ?? 1) || 1);
  return { board, turn, halfmove, fullmove };
}

export function boardToFen(
  board: (PieceDto | null)[][],
  turn: Side,
  halfmove: number,
  fullmove: number
): string {
  const rev: Record<PieceType, string> = {
    king: 'k',
    advisor: 'a',
    elephant: 'b',
    horse: 'n',
    chariot: 'r',
    cannon: 'c',
    pawn: 'p',
  };
  const ranks = board.map((row) => {
    let s = '';
    let empty = 0;
    for (const cell of row) {
      if (!cell) {
        empty++;
      } else {
        if (empty > 0) {
          s += empty;
          empty = 0;
        }
        const ch = rev[cell.pieceType];
        s += cell.side === 'red' ? ch.toUpperCase() : ch;
      }
    }
    if (empty > 0) s += empty;
    return s;
  });
  return `${ranks.join('/')} ${turn === 'red' ? 'w' : 'b'} - - ${halfmove} ${fullmove}`;
}

function inPalace(r: number, c: number, side: Side): boolean {
  if (c < 3 || c > 5) return false;
  return side === 'red' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function countBetween(
  board: (PieceDto | null)[][],
  fr: number,
  fc: number,
  tr: number,
  tc: number
): number {
  let cnt = 0;
  const dr = Math.sign(tr - fr);
  const dc = Math.sign(tc - fc);
  let r = fr + dr;
  let c = fc + dc;
  while (r !== tr || c !== tc) {
    if (board[r][c]) cnt++;
    r += dr;
    c += dc;
  }
  return cnt;
}

function canPseudoMove(
  board: (PieceDto | null)[][],
  fr: number,
  fc: number,
  tr: number,
  tc: number,
  side: Side
): boolean {
  if (tr < 0 || tr > 9 || tc < 0 || tc > 8) return false;
  if (fr === tr && fc === tc) return false;
  const p = board[fr][fc];
  if (!p || p.side !== side) return false;
  const target = board[tr][tc];
  if (target && target.side === side) return false;

  const dr = tr - fr;
  const dc = tc - fc;
  const adr = Math.abs(dr);
  const adc = Math.abs(dc);

  switch (p.pieceType) {
    case 'king':
      return adr + adc === 1 && inPalace(tr, tc, side);
    case 'advisor':
      return adr === 1 && adc === 1 && inPalace(tr, tc, side);
    case 'elephant': {
      const ownHalf = side === 'red' ? tr >= 5 : tr <= 4;
      return adr === 2 && adc === 2 && ownHalf && !board[fr + dr / 2][fc + dc / 2];
    }
    case 'horse':
      if (adr === 2 && adc === 1) return !board[fr + dr / 2][fc];
      if (adr === 1 && adc === 2) return !board[fr][fc + dc / 2];
      return false;
    case 'chariot':
      return (dr === 0 || dc === 0) && countBetween(board, fr, fc, tr, tc) === 0;
    case 'cannon':
      if (dr !== 0 && dc !== 0) return false;
      return target
        ? countBetween(board, fr, fc, tr, tc) === 1
        : countBetween(board, fr, fc, tr, tc) === 0;
    case 'pawn':
      if (side === 'red') {
        if (fr >= 5) return dr === -1 && dc === 0;
        return (dr === -1 && dc === 0) || (dr === 0 && adc === 1);
      } else {
        if (fr <= 4) return dr === 1 && dc === 0;
        return (dr === 1 && dc === 0) || (dr === 0 && adc === 1);
      }
  }
}

function isInCheck(board: (PieceDto | null)[][], side: Side): boolean {
  let kr = -1;
  let kc = -1;
  let okr = -1;
  let okc = -1;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p?.pieceType === 'king') {
        if (p.side === side) {
          kr = r;
          kc = c;
        } else {
          okr = r;
          okc = c;
        }
      }
    }
  }
  if (kr < 0) return true;
  if (kc === okc && okr >= 0 && countBetween(board, kr, kc, okr, okc) === 0) return true;
  const enemy = opp(side);
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c]?.side === enemy && canPseudoMove(board, r, c, kr, kc, enemy)) {
        return true;
      }
    }
  }
  return false;
}

function generateLegalMoves(board: (PieceDto | null)[][], side: Side): MoveDto[] {
  const moves: MoveDto[] = [];
  for (let fr = 0; fr < 10; fr++) {
    for (let fc = 0; fc < 9; fc++) {
      const p = board[fr][fc];
      if (!p || p.side !== side) continue;
      for (let tr = 0; tr < 10; tr++) {
        for (let tc = 0; tc < 9; tc++) {
          if (!canPseudoMove(board, fr, fc, tr, tc, side)) continue;
          const cap = board[tr][tc];
          board[tr][tc] = p;
          board[fr][fc] = null;
          const safe = !isInCheck(board, side);
          board[fr][fc] = p;
          board[tr][tc] = cap;
          if (safe) {
            moves.push({
              fromRow: fr,
              fromCol: fc,
              toRow: tr,
              toCol: tc,
              iccs: toIccs(fr, fc, tr, tc),
            });
          }
        }
      }
    }
  }
  return moves;
}

function formatChineseMove(board: (PieceDto | null)[][], mv: MoveDto): string {
  const p = board[mv.fromRow][mv.fromCol];
  if (!p) return mv.iccs;
  const glyph = PIECE_GLYPHS[p.side][p.pieceType];
  const fileStr = (c: number) => (p.side === 'red' ? RED_FILES[c] : String(c + 1));
  const stepStr = (n: number) => (p.side === 'red' ? RED_STEPS[n] : String(n));

  if (mv.fromRow === mv.toRow) {
    return `${glyph}${fileStr(mv.fromCol)}平${fileStr(mv.toCol)}`;
  }
  const adv = p.side === 'red' ? mv.toRow < mv.fromRow : mv.toRow > mv.fromRow;
  const act = adv ? '进' : '退';
  const dst =
    p.pieceType === 'horse' || p.pieceType === 'elephant' || p.pieceType === 'advisor'
      ? fileStr(mv.toCol)
      : stepStr(Math.abs(mv.toRow - mv.fromRow));
  return `${glyph}${fileStr(mv.fromCol)}${act}${dst}`;
}

function evalBoardRed(board: (PieceDto | null)[][]): number {
  let score = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      let val = PIECE_VAL[p.pieceType];
      if (p.pieceType === 'pawn') {
        const crossed = p.side === 'red' ? r <= 4 : r >= 5;
        if (crossed) val += 55;
      }
      if (p.pieceType === 'horse' || p.pieceType === 'cannon') {
        val += (4 - Math.abs(c - 4)) * 4;
      }
      score += p.side === 'red' ? val : -val;
    }
  }
  return score;
}

function cpToWdlRed(redCp: number): Wdl {
  const winProb = 1 / (1 + Math.exp(-redCp / 260));
  const dec = Math.tanh(Math.abs(redCp) / 420);
  const draw = Math.max(0.02, Math.min(0.45, 0.36 * (1 - dec)));
  const rem = 1 - draw;
  return {
    redWin: rem * winProb,
    draw,
    blackWin: rem * (1 - winProb),
  };
}

export class BrowserFallbackSession {
  private board: (PieceDto | null)[][] = [];
  private turn: Side = 'red';
  private halfmove = 0;
  private fullmove = 1;
  private history: MoveHistoryEntry[] = [];
  private undoStack: {
    mv: MoveDto;
    captured: PieceDto | null;
    prevHalfmove: number;
    prevFullmove: number;
  }[] = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.loadFen(INITIAL_FEN);
  }

  loadFen(fen: string): BoardSnapshot {
    const parsed = parseFenBoard(fen);
    this.board = parsed.board;
    this.turn = parsed.turn;
    this.halfmove = parsed.halfmove;
    this.fullmove = parsed.fullmove;
    this.history = [];
    this.undoStack = [];
    return this.snapshot();
  }

  playMove(
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number,
    wdl: Wdl | null = null,
    scoreCp: number | null = null
  ): BoardSnapshot {
    const legal = generateLegalMoves(this.board, this.turn);
    const mv = legal.find(
      (m) => m.fromRow === fromRow && m.fromCol === fromCol && m.toRow === toRow && m.toCol === toCol
    );
    if (!mv) throw new Error('非法着法');

    const chinese = formatChineseMove(this.board, mv);
    const mover = this.board[fromRow][fromCol]!;
    const captured = this.board[toRow][toCol];
    const prevHalfmove = this.halfmove;
    const prevFullmove = this.fullmove;

    this.board[toRow][toCol] = mover;
    this.board[fromRow][fromCol] = null;
    this.halfmove = captured ? 0 : this.halfmove + 1;
    if (this.turn === 'black') this.fullmove++;
    const playedSide = this.turn;
    this.turn = opp(this.turn);

    const fenAfter = boardToFen(this.board, this.turn, this.halfmove, this.fullmove);
    this.undoStack.push({ mv, captured, prevHalfmove, prevFullmove });
    this.history.push({
      ply: this.history.length + 1,
      side: playedSide,
      mv,
      chinese,
      captured,
      fenAfter,
      wdl,
      scoreCp,
    });
    return this.snapshot();
  }

  undo(plies: number): BoardSnapshot {
    for (let i = 0; i < plies; i++) {
      const last = this.undoStack.pop();
      if (!last) break;
      this.history.pop();
      this.turn = opp(this.turn);
      const mover = this.board[last.mv.toRow][last.mv.toCol];
      this.board[last.mv.fromRow][last.mv.fromCol] = mover;
      this.board[last.mv.toRow][last.mv.toCol] = last.captured;
      this.halfmove = last.prevHalfmove;
      this.fullmove = last.prevFullmove;
    }
    return this.snapshot();
  }

  snapshot(): BoardSnapshot {
    const legalMoves = generateLegalMoves(this.board, this.turn);
    const inCheck = isInCheck(this.board, this.turn);
    let status: GameStatus = { type: 'ongoing' };
    if (legalMoves.length === 0) {
      const reason = inCheck ? '绝杀' : '困毙';
      status =
        this.turn === 'red'
          ? { type: 'blackWin', reason: `红方${reason}` }
          : { type: 'redWin', reason: `黑方${reason}` };
    } else if (this.halfmove >= 120) {
      status = { type: 'draw', reason: '六十回合自然限着作和' };
    }

    return {
      board: this.board.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
      fen: boardToFen(this.board, this.turn, this.halfmove, this.fullmove),
      turn: this.turn,
      status,
      inCheck,
      lastMove: this.history.length > 0 ? this.history[this.history.length - 1].mv : null,
      legalMoves: status.type === 'ongoing' ? legalMoves : [],
      history: [...this.history],
      halfmoveClock: this.halfmove,
      fullmoveNumber: this.fullmove,
      canUndo: this.undoStack.length > 0,
    };
  }

  async search(
    req: SearchRequest,
    onInfo: (info: SearchInfo) => void
  ): Promise<SearchInfo> {
    const t0 = performance.now();
    const legal = generateLegalMoves(this.board, this.turn);
    if (legal.length === 0) {
      const empty: SearchInfo = {
        depth: 0,
        seldepth: 0,
        nodes: 0,
        nps: 0,
        timeMs: 0,
        scoreCp: null,
        mateIn: this.turn === 'red' ? -1 : 1,
        wdl: cpToWdlRed(this.turn === 'red' ? -2000 : 2000),
        bestMove: null,
        pv: [],
        pvChinese: [],
        multipvLines: [],
        egtbHit: false,
        engineKind: 'localNnue',
        modelName: 'Browser Preview (JS)',
        isFinal: true,
      };
      onInfo(empty);
      return empty;
    }

    // 2-ply tactical evaluation for smooth standalone browser previews
    let bestMove = legal[0];
    let bestScore = this.turn === 'red' ? -1e9 : 1e9;
    let nodes = 0;

    for (const mv of legal) {
      const mover = this.board[mv.fromRow][mv.fromCol]!;
      const cap = this.board[mv.toRow][mv.toCol];
      this.board[mv.toRow][mv.toCol] = mover;
      this.board[mv.fromRow][mv.fromCol] = null;
      nodes++;

      const replies = generateLegalMoves(this.board, opp(this.turn));
      let replyScore: number;
      if (replies.length === 0) {
        replyScore = this.turn === 'red' ? 9000 : -9000;
      } else {
        replyScore = this.turn === 'red' ? 1e9 : -1e9;
        for (const r of replies) {
          const rm = this.board[r.fromRow][r.fromCol]!;
          const rc = this.board[r.toRow][r.toCol];
          this.board[r.toRow][r.toCol] = rm;
          this.board[r.fromRow][r.fromCol] = null;
          nodes++;
          const ev = evalBoardRed(this.board) + (Math.random() - 0.5) * 8;
          this.board[r.fromRow][r.fromCol] = rm;
          this.board[r.toRow][r.toCol] = rc;
          if (this.turn === 'red' ? ev < replyScore : ev > replyScore) {
            replyScore = ev;
          }
        }
      }

      this.board[mv.fromRow][mv.fromCol] = mover;
      this.board[mv.toRow][mv.toCol] = cap;

      if (this.turn === 'red' ? replyScore > bestScore : replyScore < bestScore) {
        bestScore = replyScore;
        bestMove = mv;
      }
    }

    await new Promise((r) => window.setTimeout(r, Math.min(260, req.timeMs)));
    const elapsed = Math.max(1, Math.round(performance.now() - t0));
    const cp = Math.round(bestScore);
    const wdl = cpToWdlRed(cp);
    const chinese = formatChineseMove(this.board, bestMove);

    const info: SearchInfo = {
      depth: 2,
      seldepth: 3,
      nodes,
      nps: Math.round((nodes * 1000) / elapsed),
      timeMs: elapsed,
      scoreCp: cp,
      mateIn: null,
      wdl,
      bestMove,
      pv: [bestMove.iccs],
      pvChinese: [chinese],
      multipvLines: [
        {
          multipv: 1,
          scoreCp: cp,
          mateIn: null,
          wdl,
          pv: [bestMove.iccs],
          pvChinese: [chinese],
        },
      ],
      egtbHit: false,
      engineKind: 'localNnue',
      modelName: 'Browser Preview (JS)',
      isFinal: true,
    };
    onInfo(info);
    return info;
  }
}
