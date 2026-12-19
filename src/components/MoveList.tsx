import { useEffect, useRef } from 'react';
import type { MoveAnalysis } from '../types';
import { ClassificationIcon } from './ClassificationIcon';
import { numFor } from './chessUtils';
import './panel.css';

interface Props {
  moves: MoveAnalysis[];
  ply: number;
  onSelect: (ply: number) => void;
  /** Moves of the explored side line, shown under the move it branches from. */
  variation?: { base: number; sans: string[]; activeIndex: number; label?: string; onSelect: (index: number) => void } | null;
  /** Plies of key moments (marked in the list). */
  marks?: number[];
}

const SHOW_ICON = new Set(['brilliant', 'great', 'best', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'excellent', 'good', 'forced']);

/** Two-column move list with classification icons; auto-scrolls to the current move. */
export function MoveList({ moves, ply, onSelect, variation, marks }: Props) {
  const marked = new Set(marks ?? []);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const ensureVisible = () => {
      const el = box.querySelector<HTMLElement>('.mv.active, .var-mv.active');
      if (!el) {
        if (ply === 0) box.scrollTop = 0;
        return;
      }
      const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (top < box.scrollTop + 8) box.scrollTop = Math.max(0, top - 40);
      else if (top + el.offsetHeight > box.scrollTop + box.clientHeight - 8) box.scrollTop = top + el.offsetHeight - box.clientHeight + 40;
    };
    ensureVisible();
    // The list shrinks when content above it grows (e.g. the coach bubble or best-line box): keep the move in view.
    if (typeof ResizeObserver === 'undefined') return;
    let lastH = box.clientHeight;
    const ro = new ResizeObserver(() => {
      if (box.clientHeight !== lastH) {
        lastH = box.clientHeight;
        ensureVisible();
      }
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [ply, variation?.activeIndex, variation?.sans.length]);

  const rows: { num: number; white?: MoveAnalysis; black?: MoveAnalysis }[] = [];
  for (const m of moves) {
    const n = numFor(m);
    const last = rows[rows.length - 1];
    if (m.move.color === 'w') rows.push({ num: n, white: m });
    else if (last && last.num === n && !last.black) last.black = m;
    else rows.push({ num: n, black: m });
  }
  const hasVar = !!variation && variation.sans.length > 0;

  const cell = (m: MoveAnalysis | undefined) => {
    if (!m) return <span className="mv gr-mv empty" />;
    const p = m.move.ply;
    const active = !variation && p === ply;
    return (
      <button
        type="button"
        className={`mv gr-mv${active ? ' active' : ''}${variation && p === variation.base ? ' branch' : ''}${marked.has(p) ? ' km' : ''}`}
        onClick={() => onSelect(p)}
        title={marked.has(p) ? 'Key moment' : undefined}
      >
        {SHOW_ICON.has(m.classification) ? <ClassificationIcon classification={m.classification} size={18} /> : null}
        <span className="gr-san">{m.move.san}</span>
      </button>
    );
  };

  return (
    <div className="gr-move-list" ref={scrollRef}>
      {hasVar && variation && variation.base === 0 ? <VariationLine variation={variation} /> : null}
      {rows.map((r, idx) => {
        const plies = [r.white?.move.ply, r.black?.move.ply];
        const showVar = hasVar && variation && variation.base > 0 && plies.includes(variation.base);
        return (
          <div key={idx}>
            <div className={`gr-mv-row${idx % 2 ? ' odd' : ''}`}>
              <span className="gr-mv-num">{r.num}.</span>
              {cell(r.white)}
              {cell(r.black)}
            </div>
            {showVar && variation ? <VariationLine variation={variation} /> : null}
          </div>
        );
      })}
      {moves.length === 0 ? <div className="gr-mv-empty">No moves</div> : null}
    </div>
  );
}


function VariationLine({ variation }: { variation: NonNullable<Props['variation']> }) {
  return (
    <div className="gr-variation">
      <span className="gr-var-label">{variation.label ?? 'Exploring:'}</span>
      {variation.sans.map((s, i) => (
        <button
          type="button"
          key={i}
          className={`var-mv gr-var-mv${i === variation.activeIndex ? ' active' : ''}`}
          onClick={() => variation.onSelect(i)}
        >
          {s}
        </button>
      ))}
    </div>
  );
}
