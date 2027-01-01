/**
 * Pure-browser fallback rules session + multi-tab BroadcastChannel LAN simulator.
 * Only used when previewing `npm run dev` in a web browser outside Tauri v2.
 * Inside Tauri Desktop/Android, all rules run in `xiangqi-core` and real LAN networking
 * runs in `xiangqi-net` (async UDP discovery + framed TCP).
 */

import {
  BoardSnapshot,
  GameStatus,
  LanEvent,
  LanInvite,
  LanMatchInfo,
  LanPeer,
  LanStateSnapshot,
  MoveDto,
  MoveHistoryEntry,
  PIECE_GLYPHS,
  PieceDto,
  PieceType,
  Side,
  SidePreference,
  TimeControl,
} from '../types/protocol';

export const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

const RED_FILES = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const RED_STEPS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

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
  if (rows.length !== 10) throw new Error('FEN 格式无效：应包含 10 行');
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
      if (!cell) empty++;
      else {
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

export class BrowserFallbackSession {
  private board: (PieceDto | null)[][] = [];
  private initialFen = INITIAL_FEN;
  private turn: Side = 'red';
  private halfmove = 0;
  private fullmove = 1;
  private history: MoveHistoryEntry[] = [];
  private manualStatus: GameStatus | null = null;
  private undoStack: {
    mv: MoveDto;
    captured: PieceDto | null;
    prevHalfmove: number;
    prevFullmove: number;
  }[] = [];

  constructor() {
    this.reset();
  }

  reset(): BoardSnapshot {
    return this.loadFen(INITIAL_FEN);
  }

  loadFen(fen: string): BoardSnapshot {
    const parsed = parseFenBoard(fen);
    this.initialFen = fen.trim();
    this.board = parsed.board;
    this.turn = parsed.turn;
    this.halfmove = parsed.halfmove;
    this.fullmove = parsed.fullmove;
    this.history = [];
    this.undoStack = [];
    this.manualStatus = null;
    return this.snapshot();
  }

  playMove(fromRow: number, fromCol: number, toRow: number, toCol: number): BoardSnapshot {
    if (this.manualStatus) throw new Error('对局已结束');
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
      wdl: null,
      scoreCp: null,
    });
    return this.snapshot();
  }

  undo(plies: number): BoardSnapshot {
    this.manualStatus = null;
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

  resign(side: Side, reason?: string): BoardSnapshot {
    const r = reason || (side === 'red' ? '红方认输' : '黑方认输');
    this.manualStatus = side === 'red' ? { type: 'blackWin', reason: r } : { type: 'redWin', reason: r };
    return this.snapshot();
  }

  agreeDraw(reason?: string): BoardSnapshot {
    this.manualStatus = { type: 'draw', reason: reason || '双方协议和棋' };
    return this.snapshot();
  }

  timeoutLoss(side: Side): BoardSnapshot {
    this.manualStatus =
      side === 'red'
        ? { type: 'blackWin', reason: '红方超时判负' }
        : { type: 'redWin', reason: '黑方超时判负' };
    return this.snapshot();
  }

  exportPgn(redName: string, blackName: string, event: string): string {
    const snap = this.snapshot();
    const res =
      snap.status.type === 'redWin'
        ? '1-0'
        : snap.status.type === 'blackWin'
        ? '0-1'
        : snap.status.type === 'draw'
        ? '1/2-1/2'
        : '*';
    const lines = [
      '[Game "Chinese Chess"]',
      `[Event "${event}"]`,
      `[Red "${redName}"]`,
      `[Black "${blackName}"]`,
    ];
    if (this.initialFen !== INITIAL_FEN) lines.push(`[FEN "${this.initialFen}"]`);
    lines.push(`[Result "${res}"]`, '');
    let movesLine = '';
    this.history.forEach((h, idx) => {
      if (idx % 2 === 0) movesLine += `${idx / 2 + 1}. ${h.chinese} `;
      else {
        movesLine += `${h.chinese}\n`;
      }
    });
    if (movesLine.trim()) lines.push(movesLine.trim());
    lines.push(res);
    return lines.join('\n');
  }

  snapshot(): BoardSnapshot {
    const legalMoves = generateLegalMoves(this.board, this.turn);
    const inCheck = isInCheck(this.board, this.turn);
    let status: GameStatus = this.manualStatus ?? { type: 'ongoing' };
    if (status.type === 'ongoing') {
      if (legalMoves.length === 0) {
        const reason = inCheck ? '绝杀' : '困毙';
        status =
          this.turn === 'red'
            ? { type: 'blackWin', reason: `红方${reason}` }
            : { type: 'redWin', reason: `黑方${reason}` };
      } else if (this.halfmove >= 120) {
        status = { type: 'draw', reason: '六十回合自然限着作和' };
      }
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
}

/**
 * Multi-tab LAN simulator over `BroadcastChannel` for pure-browser testing without Tauri.
 * Open two browser tabs at the same URL and they can discover each other and play live!
 */
export class BrowserBroadcastLan {
  private peerId = `tab_${Math.random().toString(36).slice(2, 10)}`;
  private tcpPort = 20000 + Math.floor(Math.random() * 9000);
  private nickname = '棋友';
  private running = false;
  private channel: BroadcastChannel | null = null;
  private beaconTimer: number | null = null;
  private peers = new Map<string, LanPeer>();
  private activeMatch: LanMatchInfo | null = null;
  private opponentPeerId: string | null = null;
  private pendingOutgoingTo: string | null = null;
  private pendingIncoming: LanInvite | null = null;
  private listeners = new Set<(ev: LanEvent) => void>();

  subscribe(fn: (ev: LanEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(ev: LanEvent) {
    this.listeners.forEach((fn) => fn(ev));
  }

  private post(payload: Record<string, unknown>) {
    this.channel?.postMessage({ ...payload, senderId: this.peerId });
  }

  start(nickname: string): LanStateSnapshot {
    this.nickname = nickname.trim() || '棋友';
    if (!this.running && typeof BroadcastChannel !== 'undefined') {
      this.running = true;
      this.channel = new BroadcastChannel('xiangqi-lan-preview-v2');
      this.channel.onmessage = (ev) => this.handleMessage(ev.data);
      this.sendBeacon();
      this.beaconTimer = window.setInterval(() => {
        this.prunePeers();
        this.sendBeacon();
      }, 2000);
    }
    return this.state();
  }

  stop() {
    this.leaveMatch();
    this.running = false;
    if (this.beaconTimer !== null) {
      window.clearInterval(this.beaconTimer);
      this.beaconTimer = null;
    }
    this.channel?.close();
    this.channel = null;
    this.peers.clear();
  }

  state(): LanStateSnapshot {
    return {
      running: this.running,
      peerId: this.peerId,
      nickname: this.nickname,
      localIp: '127.0.0.1 (浏览器多标签预览)',
      tcpPort: this.tcpPort,
      peers: Array.from(this.peers.values()),
      activeMatch: this.activeMatch,
      pendingOutgoingTo: this.pendingOutgoingTo,
      pendingIncoming: this.pendingIncoming,
    };
  }

  refresh() {
    if (this.running) this.sendBeacon();
  }

  sendInvite(ip: string, port: number, inviterSide: SidePreference, timeControl: TimeControl) {
    const targetPeer = Array.from(this.peers.values()).find((p) => p.tcpPort === port);
    const targetId = targetPeer?.peerId ?? `port_${port}`;
    this.pendingOutgoingTo = targetPeer ? targetPeer.name : `${ip}:${port}`;
    this.post({
      kind: 'invite',
      targetId,
      targetPort: port,
      invite: {
        inviteId: `inv_${Date.now()}`,
        fromPeerId: this.peerId,
        fromName: this.nickname,
        fromIp: '127.0.0.1',
        fromPort: this.tcpPort,
        inviterSide,
        timeControl,
      } satisfies LanInvite,
    });
  }

  cancelInvite() {
    this.pendingOutgoingTo = null;
  }

  respondInvite(accept: boolean): LanMatchInfo | null {
    const inv = this.pendingIncoming;
    this.pendingIncoming = null;
    if (!inv) return null;

    const inviterSide: Side =
      inv.inviterSide === 'random' ? (Math.random() < 0.5 ? 'red' : 'black') : inv.inviterSide;

    if (!accept) {
      this.post({
        kind: 'inviteResponse',
        targetId: inv.fromPeerId,
        accepted: false,
        responderName: this.nickname,
        reason: '对方拒绝了邀请',
      });
      return null;
    }

    const matchId = `m_${Date.now()}`;
    const mySide: Side = opp(inviterSide);
    this.opponentPeerId = inv.fromPeerId;
    this.activeMatch = {
      matchId,
      opponentName: inv.fromName,
      opponentIp: inv.fromIp,
      mySide,
      timeControl: inv.timeControl,
    };
    this.post({
      kind: 'inviteResponse',
      targetId: inv.fromPeerId,
      accepted: true,
      matchId,
      responderName: this.nickname,
      assignedInviterSide: inviterSide,
      timeControl: inv.timeControl,
    });
    this.emit({ event: 'matchStarted', matchInfo: this.activeMatch });
    return this.activeMatch;
  }

  sendMove(fromRow: number, fromCol: number, toRow: number, toCol: number, ply: number, remainingMs: number | null) {
    if (!this.opponentPeerId) return;
    this.post({ kind: 'move', targetId: this.opponentPeerId, fromRow, fromCol, toRow, toCol, ply, remainingMs });
  }

  requestUndo() {
    if (this.opponentPeerId) this.post({ kind: 'undoRequest', targetId: this.opponentPeerId, byName: this.nickname });
  }
  respondUndo(accepted: boolean) {
    if (this.opponentPeerId) this.post({ kind: 'undoResponse', targetId: this.opponentPeerId, accepted });
  }
  offerDraw() {
    if (this.opponentPeerId) this.post({ kind: 'drawOffer', targetId: this.opponentPeerId, byName: this.nickname });
  }
  respondDraw(accepted: boolean) {
    if (this.opponentPeerId) this.post({ kind: 'drawResponse', targetId: this.opponentPeerId, accepted });
  }
  resign() {
    if (this.opponentPeerId) this.post({ kind: 'resign', targetId: this.opponentPeerId, byName: this.nickname });
  }
  requestRematch() {
    if (this.opponentPeerId) this.post({ kind: 'rematchRequest', targetId: this.opponentPeerId, byName: this.nickname });
  }
  respondRematch(accepted: boolean): Side | null {
    if (!this.opponentPeerId || !this.activeMatch) return null;
    const newMySide = accepted ? opp(this.activeMatch.mySide) : null;
    if (newMySide) this.activeMatch = { ...this.activeMatch, mySide: newMySide };
    this.post({
      kind: 'rematchResponse',
      targetId: this.opponentPeerId,
      accepted,
      newRequestorSide: newMySide ? opp(newMySide) : null,
    });
    return newMySide;
  }
  sendChat(text: string) {
    if (this.opponentPeerId) {
      this.post({ kind: 'chat', targetId: this.opponentPeerId, fromName: this.nickname, text, timestampMs: Date.now() });
    }
  }
  leaveMatch() {
    if (this.opponentPeerId) {
      this.post({ kind: 'leave', targetId: this.opponentPeerId, byName: this.nickname });
    }
    this.opponentPeerId = null;
    this.activeMatch = null;
  }

  private sendBeacon() {
    this.post({
      kind: 'beacon',
      peer: {
        peerId: this.peerId,
        name: this.nickname,
        ip: '127.0.0.1',
        tcpPort: this.tcpPort,
        lastSeenMs: Date.now(),
        inMatch: this.activeMatch !== null,
      } satisfies LanPeer,
    });
  }

  private prunePeers() {
    const cutoff = Date.now() - 8000;
    let changed = false;
    for (const [id, p] of this.peers) {
      if (p.lastSeenMs < cutoff) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) this.emit({ event: 'peersUpdated', peers: Array.from(this.peers.values()) });
  }

  private handleMessage(msg: Record<string, unknown>) {
    if (!msg || msg.senderId === this.peerId) return;
    if (msg.kind === 'beacon') {
      const peer = msg.peer as LanPeer;
      this.peers.set(peer.peerId, { ...peer, lastSeenMs: Date.now() });
      this.emit({ event: 'peersUpdated', peers: Array.from(this.peers.values()) });
      return;
    }

    const matchesMe = msg.targetId === this.peerId || msg.targetPort === this.tcpPort;
    if (!matchesMe) return;

    if (msg.kind === 'invite') {
      const invite = msg.invite as LanInvite;
      if (this.activeMatch || this.pendingIncoming) {
        this.post({
          kind: 'inviteResponse',
          targetId: invite.fromPeerId,
          accepted: false,
          responderName: this.nickname,
          reason: '对方正在对局中',
        });
        return;
      }
      this.pendingIncoming = invite;
      this.emit({ event: 'inviteReceived', invite });
    } else if (msg.kind === 'inviteResponse') {
      this.pendingOutgoingTo = null;
      if (msg.accepted) {
        this.opponentPeerId = String(msg.senderId);
        this.activeMatch = {
          matchId: String(msg.matchId),
          opponentName: String(msg.responderName),
          opponentIp: '127.0.0.1',
          mySide: msg.assignedInviterSide as Side,
          timeControl: msg.timeControl as TimeControl,
        };
        this.emit({ event: 'matchStarted', matchInfo: this.activeMatch });
      } else {
        this.emit({
          event: 'inviteRejected',
          byName: String(msg.responderName),
          reason: String(msg.reason || '对方拒绝了邀请'),
        });
      }
    } else if (msg.kind === 'move') {
      this.emit({
        event: 'opponentMove',
        fromRow: Number(msg.fromRow),
        fromCol: Number(msg.fromCol),
        toRow: Number(msg.toRow),
        toCol: Number(msg.toCol),
        ply: Number(msg.ply),
        remainingMs: msg.remainingMs === null ? null : Number(msg.remainingMs),
      });
    } else if (msg.kind === 'undoRequest') {
      this.emit({ event: 'undoRequested', byName: String(msg.byName) });
    } else if (msg.kind === 'undoResponse') {
      this.emit({ event: 'undoResolved', accepted: Boolean(msg.accepted) });
    } else if (msg.kind === 'drawOffer') {
      this.emit({ event: 'drawOffered', byName: String(msg.byName) });
    } else if (msg.kind === 'drawResponse') {
      this.emit({ event: 'drawResolved', accepted: Boolean(msg.accepted) });
    } else if (msg.kind === 'resign') {
      this.emit({ event: 'opponentResigned', byName: String(msg.byName) });
    } else if (msg.kind === 'rematchRequest') {
      this.emit({ event: 'rematchRequested', byName: String(msg.byName) });
    } else if (msg.kind === 'rematchResponse') {
      const accepted = Boolean(msg.accepted);
      const newSide = (msg.newRequestorSide as Side | null) ?? null;
      if (accepted && newSide && this.activeMatch) {
        this.activeMatch = { ...this.activeMatch, mySide: newSide };
      }
      this.emit({ event: 'rematchResolved', accepted, newMySide: newSide });
    } else if (msg.kind === 'chat') {
      this.emit({
        event: 'chatReceived',
        fromName: String(msg.fromName),
        text: String(msg.text),
        timestampMs: Number(msg.timestampMs),
      });
    } else if (msg.kind === 'leave') {
      this.opponentPeerId = null;
      this.activeMatch = null;
      this.emit({ event: 'peerDisconnected', reason: `${String(msg.byName)} 离开了房间` });
    }
  }
}
