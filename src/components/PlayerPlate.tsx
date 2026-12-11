import { formatClock, materialFromFen } from './chessUtils';

interface Props {
  color: 'w' | 'b';
  name: string;
  rating?: number;
  clock?: number;
  fen: string;
  active?: boolean;
}

const GLYPH: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' };

/** Name plate above/below the board: avatar, name, rating, captured material and clock. */
export function PlayerPlate({ color, name, rating, clock, fen, active }: Props) {
  const mat = materialFromFen(fen);
  const captured = mat.captured[color];
  const adv = color === 'w' ? mat.diff : -mat.diff;
  const clockStr = formatClock(clock);
  return (
    <div className="player-plate">
      <div className={`avatar avatar-${color}`} aria-hidden>
        {color === 'w' ? '♔' : '♚'}
      </div>
      <div className="player-info">
        <div className="player-name">
          <span className="name">{name || (color === 'w' ? 'White' : 'Black')}</span>
          {rating ? <span className="rating">({rating})</span> : null}
        </div>
        <div className={`captured captured-${color === 'w' ? 'b' : 'w'}`}>
          {captured.map((p, i) => (
            <span key={i} className="cap-piece">{GLYPH[p]}</span>
          ))}
          {adv > 0 ? <span className="adv">+{adv}</span> : null}
        </div>
      </div>
      {clockStr ? <div className={`clock clock-${color}${active ? ' active' : ''}`}>{clockStr}</div> : null}
    </div>
  );
}
