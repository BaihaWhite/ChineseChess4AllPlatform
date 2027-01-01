import React, { useMemo, useRef, useState } from 'react';
import { MoveDto, PIECE_GLYPHS, PieceDto, Side } from '../types/protocol';

interface ChessBoardProps {
  board: (PieceDto | null)[][];
  turn: Side;
  flipped: boolean;
  interactive: boolean;
  inCheck: boolean;
  lastMove: MoveDto | null;
  legalMoves: MoveDto[];
  pvMove: MoveDto | null;
  showCoordinates: boolean;
  showPvArrow: boolean;
  checkBannerKey: number;
  onSelectPiece?: () => void;
  onMove: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
}

const CELL = 90;
const MARGIN_X = 80;
const MARGIN_Y = 92;
const VIEW_W = MARGIN_X * 2 + CELL * 8; // 880
const VIEW_H = MARGIN_Y * 2 + CELL * 9; // 994
const PIECE_R = 38.5;

const RED_FILE_LABELS = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_FILE_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Standard Xiangqi star-cross positions (cannon & pawn points)
const STAR_POINTS: [number, number][] = [
  [2, 1],
  [2, 7],
  [3, 0],
  [3, 2],
  [3, 4],
  [3, 6],
  [3, 8],
  [6, 0],
  [6, 2],
  [6, 4],
  [6, 6],
  [6, 8],
  [7, 1],
  [7, 7],
];

function cx(vCol: number): number {
  return MARGIN_X + vCol * CELL;
}

function cy(vRow: number): number {
  return MARGIN_Y + vRow * CELL;
}

function StarMark({ x, y, col }: { x: number; y: number; col: number }) {
  const gap = 7;
  const arm = 13;
  const paths: string[] = [];
  const drawLeft = col > 0;
  const drawRight = col < 8;

  if (drawLeft) {
    paths.push(`M ${x - gap - arm} ${y - gap} H ${x - gap} V ${y - gap - arm}`);
    paths.push(`M ${x - gap - arm} ${y + gap} H ${x - gap} V ${y + gap + arm}`);
  }
  if (drawRight) {
    paths.push(`M ${x + gap + arm} ${y - gap} H ${x + gap} V ${y - gap - arm}`);
    paths.push(`M ${x + gap + arm} ${y + gap} H ${x + gap} V ${y + gap + arm}`);
  }

  return (
    <path
      d={paths.join(' ')}
      fill="none"
      stroke="var(--board-ink)"
      strokeWidth={1.65}
      strokeLinecap="square"
      opacity={0.78}
    />
  );
}

function CornerBrackets({
  x,
  y,
  radius,
  color,
  strokeWidth = 2.6,
}: {
  x: number;
  y: number;
  radius: number;
  color: string;
  strokeWidth?: number;
}) {
  const len = 12;
  const d = [
    `M ${x - radius} ${y - radius + len} V ${y - radius} H ${x - radius + len}`,
    `M ${x + radius - len} ${y - radius} H ${x + radius} V ${y - radius + len}`,
    `M ${x - radius} ${y + radius - len} V ${y + radius} H ${x - radius + len}`,
    `M ${x + radius - len} ${y + radius} H ${x + radius} V ${y + radius - len}`,
  ].join(' ');
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  board,
  turn,
  flipped,
  interactive,
  inCheck,
  lastMove,
  legalMoves,
  pvMove,
  showCoordinates,
  showPvArrow,
  checkBannerKey,
  onSelectPiece,
  onMove,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const [dragState, setDragState] = useState<{
    fromRow: number;
    fromCol: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  const toVisual = (row: number, col: number) => ({
    vr: flipped ? 9 - row : row,
    vc: flipped ? 8 - col : col,
  });

  const toBoardFromSvg = (svgX: number, svgY: number): { row: number; col: number } | null => {
    const vc = Math.round((svgX - MARGIN_X) / CELL);
    const vr = Math.round((svgY - MARGIN_Y) / CELL);
    if (vr < 0 || vr > 9 || vc < 0 || vc > 8) return null;
    return {
      row: flipped ? 9 - vr : vr,
      col: flipped ? 8 - vc : vc,
    };
  };

  const clientToSvg = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_W,
      y: ((clientY - rect.top) / rect.height) * VIEW_H,
    };
  };

  const selectedMoves = useMemo(() => {
    if (!selected) return [];
    return legalMoves.filter(
      (m) => m.fromRow === selected.row && m.fromCol === selected.col
    );
  }, [selected, legalMoves]);

  // Clear stale selection if board turn/pieces changed
  const validSelection =
    selected &&
    board[selected.row]?.[selected.col]?.side === turn &&
    interactive
      ? selected
      : null;

  const activeTargets = validSelection ? selectedMoves : [];

  const checkedKingPos = useMemo(() => {
    if (!inCheck) return null;
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const p = board[r][c];
        if (p && p.pieceType === 'king' && p.side === turn) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }, [board, inCheck, turn]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    if (!pt) return;
    const sq = toBoardFromSvg(pt.x, pt.y);
    if (!sq) {
      setSelected(null);
      return;
    }

    const clickedPiece = board[sq.row][sq.col];

    // If a piece is already selected and user clicks a valid target, execute immediately
    if (validSelection) {
      const targetMove = activeTargets.find(
        (m) => m.toRow === sq.row && m.toCol === sq.col
      );
      if (targetMove) {
        setSelected(null);
        setDragState(null);
        onMove(validSelection.row, validSelection.col, sq.row, sq.col);
        return;
      }
    }

    // Select own piece and arm drag-to-move
    if (clickedPiece && clickedPiece.side === turn) {
      setSelected(sq);
      onSelectPiece?.();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragState({
        fromRow: sq.row,
        fromCol: sq.col,
        x: pt.x,
        y: pt.y,
        moved: false,
      });
    } else {
      setSelected(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    if (!pt) return;
    const { vr, vc } = toVisual(dragState.fromRow, dragState.fromCol);
    const dist = Math.hypot(pt.x - cx(vc), pt.y - cy(vr));
    setDragState((prev) =>
      prev ? { ...prev, x: pt.x, y: pt.y, moved: prev.moved || dist > 14 } : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    const wasDragged = dragState.moved;
    const { fromRow, fromCol } = dragState;
    setDragState(null);

    if (wasDragged && pt) {
      const sq = toBoardFromSvg(pt.x, pt.y);
      if (sq && (sq.row !== fromRow || sq.col !== fromCol)) {
        const isLegal = legalMoves.some(
          (m) =>
            m.fromRow === fromRow &&
            m.fromCol === fromCol &&
            m.toRow === sq.row &&
            m.toCol === sq.col
        );
        if (isLegal) {
          setSelected(null);
          onMove(fromRow, fromCol, sq.row, sq.col);
        }
      }
    }
  };

  const topLabels = flipped ? RED_FILE_LABELS.slice().reverse() : BLACK_FILE_LABELS;
  const bottomLabels = flipped ? BLACK_FILE_LABELS.slice().reverse() : RED_FILE_LABELS;

  return (
    <div
      className="relative flex h-full w-full items-center justify-center"
      style={{ containerType: 'size' }}
    >
      <div
        className="relative rounded-[18px] p-[6px] sm:p-[9px]"
        style={{
          width: `min(100cqw, calc(100cqh * ${VIEW_W} / ${VIEW_H}))`,
          height: `min(100cqh, calc(100cqw * ${VIEW_H} / ${VIEW_W}))`,
          background:
            'linear-gradient(155deg, var(--board-frame-top) 0%, var(--board-frame-bot) 100%)',
          boxShadow: 'var(--shadow-board)',
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className={`block h-full w-full rounded-[12px] touch-none ${
            interactive ? 'cursor-pointer' : 'cursor-default'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => setDragState(null)}
        >
          <defs>
            <linearGradient id="woodSurface" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--board-wood-top)" />
              <stop offset="52%" stopColor="var(--board-wood-mid)" />
              <stop offset="100%" stopColor="var(--board-wood-bot)" />
            </linearGradient>

            <radialGradient id="woodVignette" cx="50%" cy="46%" r="65%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#3b200a" stopOpacity="0.16" />
            </radialGradient>

            <radialGradient id="pieceSurface" cx="34%" cy="28%" r="72%">
              <stop offset="0%" stopColor="var(--piece-fill-top)" />
              <stop offset="68%" stopColor="var(--piece-fill-bot)" />
              <stop offset="100%" stopColor="#c7a069" />
            </radialGradient>

            <filter id="pieceShadow" x="-25%" y="-25%" width="150%" height="165%">
              <feDropShadow dx="0" dy="4.2" stdDeviation="3.4" floodColor="#1f1005" floodOpacity="0.42" />
            </filter>

            <filter id="pieceLiftShadow" x="-35%" y="-35%" width="170%" height="185%">
              <feDropShadow dx="0" dy="10" stdDeviation="7" floodColor="#1a0d04" floodOpacity="0.52" />
            </filter>

            <marker
              id="pvArrowHead"
              markerWidth="7"
              markerHeight="7"
              refX="5.2"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0.7, 6.2 3.5, 0 6.3" fill="#1d8f72" opacity="0.88" />
            </marker>
          </defs>

          {/* Warm wooden board background */}
          <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="url(#woodSurface)" />
          <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="url(#woodVignette)" />

          {/* Subtle horizontal wood grain streaks */}
          <g opacity="0.045" stroke="#422108" strokeWidth="1.2">
            {Array.from({ length: 18 }).map((_, i) => (
              <line
                key={i}
                x1="0"
                y1={28 + i * 54}
                x2={VIEW_W}
                y2={36 + i * 54}
              />
            ))}
          </g>

          {/* Double decorative outer border */}
          <rect
            x={MARGIN_X - 10}
            y={MARGIN_Y - 10}
            width={CELL * 8 + 20}
            height={CELL * 9 + 20}
            fill="none"
            stroke="var(--board-ink)"
            strokeWidth={3.4}
            opacity={0.85}
          />
          <rect
            x={MARGIN_X}
            y={MARGIN_Y}
            width={CELL * 8}
            height={CELL * 9}
            fill="none"
            stroke="var(--board-ink)"
            strokeWidth={1.8}
            opacity={0.88}
          />

          {/* Horizontal rank lines */}
          <g stroke="var(--board-ink)" strokeWidth={1.6} opacity={0.84}>
            {Array.from({ length: 8 }).map((_, idx) => {
              const r = idx + 1;
              return (
                <line
                  key={`hr-${r}`}
                  x1={MARGIN_X}
                  y1={cy(r)}
                  x2={MARGIN_X + CELL * 8}
                  y2={cy(r)}
                />
              );
            })}

            {/* Vertical file lines broken across the Chu-Han river */}
            {Array.from({ length: 7 }).map((_, idx) => {
              const c = idx + 1;
              return (
                <React.Fragment key={`vf-${c}`}>
                  <line x1={cx(c)} y1={cy(0)} x2={cx(c)} y2={cy(4)} />
                  <line x1={cx(c)} y1={cy(5)} x2={cx(c)} y2={cy(9)} />
                </React.Fragment>
              );
            })}

            {/* Top & bottom Nine-Palace diagonals */}
            <line x1={cx(3)} y1={cy(0)} x2={cx(5)} y2={cy(2)} />
            <line x1={cx(5)} y1={cy(0)} x2={cx(3)} y2={cy(2)} />
            <line x1={cx(3)} y1={cy(7)} x2={cx(5)} y2={cy(9)} />
            <line x1={cx(5)} y1={cy(7)} x2={cx(3)} y2={cy(9)} />
          </g>

          {/* Cannon & Pawn star-cross marks (星花) */}
          {STAR_POINTS.map(([r, c]) => (
            <StarMark key={`star-${r}-${c}`} x={cx(c)} y={cy(r)} col={c} />
          ))}

          {/* Chu River / Han Border calligraphy */}
          <g
            className="font-serif-xiangqi"
            fill="var(--board-ink)"
            opacity={0.72}
            fontSize={40}
            fontWeight={600}
            dominantBaseline="central"
            textAnchor="middle"
          >
            <text x={MARGIN_X + CELL * 2} y={cy(4.5)} letterSpacing="12">
              {flipped ? '漢 界' : '楚 河'}
            </text>
            <text x={MARGIN_X + CELL * 6} y={cy(4.5)} letterSpacing="12">
              {flipped ? '楚 河' : '漢 界'}
            </text>
          </g>

          {/* Optional file coordinates */}
          {showCoordinates && (
            <g
              fill="var(--board-ink)"
              opacity={0.78}
              fontSize={22}
              fontWeight={600}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {topLabels.map((lbl, c) => (
                <text key={`top-${c}`} x={cx(c)} y={MARGIN_Y - 58}>
                  {lbl}
                </text>
              ))}
              {bottomLabels.map((lbl, c) => (
                <text
                  key={`bot-${c}`}
                  x={cx(c)}
                  y={MARGIN_Y + CELL * 9 + 58}
                  className="font-serif-xiangqi"
                >
                  {lbl}
                </text>
              ))}
            </g>
          )}

          {/* Last move subtle brass brackets & origin marker */}
          {lastMove && (() => {
            const fromV = toVisual(lastMove.fromRow, lastMove.fromCol);
            const toV = toVisual(lastMove.toRow, lastMove.toCol);
            return (
              <g pointerEvents="none">
                <circle
                  cx={cx(fromV.vc)}
                  cy={cy(fromV.vr)}
                  r={10}
                  fill="none"
                  stroke="#9c6a1b"
                  strokeWidth={2.5}
                  opacity={0.72}
                />
                <circle
                  cx={cx(fromV.vc)}
                  cy={cy(fromV.vr)}
                  r={4.2}
                  fill="#9c6a1b"
                  opacity={0.75}
                />
                <CornerBrackets
                  x={cx(toV.vc)}
                  y={cy(toV.vr)}
                  radius={PIECE_R + 4.5}
                  color="#b37b1d"
                  strokeWidth={3}
                />
              </g>
            );
          })()}

          {/* Live AI Principal Variation suggestion arrow */}
          {showPvArrow && pvMove && (() => {
            const fromV = toVisual(pvMove.fromRow, pvMove.fromCol);
            const toV = toVisual(pvMove.toRow, pvMove.toCol);
            const x1 = cx(fromV.vc);
            const y1 = cy(fromV.vr);
            const x2 = cx(toV.vc);
            const y2 = cy(toV.vr);
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            if (len < 1) return null;
            const sx = x1 + (dx / len) * 24;
            const sy = y1 + (dy / len) * 24;
            const ex = x2 - (dx / len) * 26;
            const ey = y2 - (dy / len) * 26;
            return (
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke="#1d8f72"
                strokeWidth={7.5}
                strokeLinecap="round"
                opacity={0.62}
                markerEnd="url(#pvArrowHead)"
                pointerEvents="none"
              />
            );
          })()}

          {/* Checked king danger pulse */}
          {checkedKingPos && (() => {
            const kv = toVisual(checkedKingPos.row, checkedKingPos.col);
            return (
              <circle
                cx={cx(kv.vc)}
                cy={cy(kv.vr)}
                r={PIECE_R + 7}
                fill="rgba(205, 34, 28, 0.22)"
                stroke="#d62820"
                strokeWidth={3.5}
                className="animate-check-ring"
                pointerEvents="none"
              />
            );
          })()}

          {/* Pieces */}
          {board.map((rowArr, r) =>
            rowArr.map((piece, c) => {
              if (!piece) return null;
              const isDragged =
                dragState?.moved &&
                dragState.fromRow === r &&
                dragState.fromCol === c;
              if (isDragged) return null;

              const isSelected =
                validSelection?.row === r && validSelection?.col === c;
              const { vr, vc } = toVisual(r, c);
              const px = cx(vc);
              const py = cy(vr);
              const strokeColor =
                piece.side === 'red' ? 'var(--piece-red)' : 'var(--piece-black)';

              return (
                <g
                  key={`p-${r}-${c}-${piece.side}-${piece.pieceType}`}
                  className="piece-node"
                  transform={`translate(${px}, ${py}) scale(${isSelected ? 1.09 : 1})`}
                  filter={isSelected ? 'url(#pieceLiftShadow)' : 'url(#pieceShadow)'}
                >
                  {isSelected && (
                    <circle
                      r={PIECE_R + 5.5}
                      fill="none"
                      stroke="#c88d25"
                      strokeWidth={3}
                      opacity={0.95}
                    />
                  )}
                  <circle
                    r={PIECE_R}
                    fill="url(#pieceSurface)"
                    stroke="var(--piece-rim)"
                    strokeWidth={2.2}
                  />
                  <circle
                    r={PIECE_R - 5.2}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={1.65}
                    opacity={0.78}
                  />
                  <text
                    className="font-serif-xiangqi"
                    y={1.5}
                    fill={strokeColor}
                    fontSize={41}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {PIECE_GLYPHS[piece.side][piece.pieceType]}
                  </text>
                </g>
              );
            })
          )}

          {/* Legal move target indicators (rendered above pieces so capture rings stay crisp) */}
          {activeTargets.map((m) => {
            const { vr, vc } = toVisual(m.toRow, m.toCol);
            const tx = cx(vc);
            const ty = cy(vr);
            const isCapture = board[m.toRow][m.toCol] !== null;
            return isCapture ? (
              <g key={`cap-${m.iccs}`} pointerEvents="none">
                <circle
                  cx={tx}
                  cy={ty}
                  r={PIECE_R + 3.5}
                  fill="rgba(186, 36, 30, 0.14)"
                  stroke="#c82d25"
                  strokeWidth={3.2}
                />
              </g>
            ) : (
              <g key={`dot-${m.iccs}`} pointerEvents="none">
                <circle cx={tx} cy={ty} r={11.5} fill="rgba(42, 31, 20, 0.28)" />
                <circle cx={tx} cy={ty} r={6} fill="#fbf6eb" opacity={0.92} />
              </g>
            );
          })}

          {/* Elevated piece currently being dragged under pointer */}
          {dragState?.moved && (() => {
            const piece = board[dragState.fromRow]?.[dragState.fromCol];
            if (!piece) return null;
            const strokeColor =
              piece.side === 'red' ? 'var(--piece-red)' : 'var(--piece-black)';
            return (
              <g
                className="piece-node dragging"
                transform={`translate(${dragState.x}, ${dragState.y}) scale(1.13)`}
                filter="url(#pieceLiftShadow)"
                pointerEvents="none"
              >
                <circle
                  r={PIECE_R}
                  fill="url(#pieceSurface)"
                  stroke="#c88d25"
                  strokeWidth={2.8}
                />
                <circle
                  r={PIECE_R - 5.2}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={1.65}
                  opacity={0.85}
                />
                <text
                  className="font-serif-xiangqi"
                  y={1.5}
                  fill={strokeColor}
                  fontSize={41}
                  fontWeight={700}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {PIECE_GLYPHS[piece.side][piece.pieceType]}
                </text>
              </g>
            );
          })()}
        </svg>

        {/* Transient Check ("將軍") Calligraphy Stamp */}
        {checkBannerKey > 0 && inCheck && (
          <div
            key={checkBannerKey}
            className="animate-check-banner pointer-events-none absolute left-1/2 top-1/2 z-20 rounded-xl border px-6 py-2.5 shadow-2xl backdrop-blur-md"
            style={{
              background: 'rgba(155, 24, 20, 0.9)',
              borderColor: 'rgba(244, 212, 152, 0.6)',
              color: '#fdf5e4',
            }}
          >
            <span className="font-serif-xiangqi text-3xl font-bold tracking-[0.28em]">
              將軍
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
