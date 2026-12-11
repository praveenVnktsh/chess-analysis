import { useEffect, useState } from 'react';
import { formatClock, materialFromFen } from './chessUtils';
import {
  fetchPlayerProfile,
  flagEmoji,
  getCachedProfile,
  isLookupableUsername,
  type PlayerProfile,
} from '../import/profile';
import './players.css';

interface Props {
  color: 'w' | 'b';
  name: string;
  rating?: number;
  /** Seconds left on this player's clock; the clock box is hidden when undefined. */
  clock?: number;
  /** Current position; used to derive captured material when `captured` is not given. */
  fen?: string;
  /** This side is to move (shows the clock icon / highlights the clock). */
  active?: boolean;
  /** Override: pieces captured BY this player (lowercase type letters) and material lead. */
  captured?: { pieces: string[]; advantage: number };
  /** Explicit avatar URL; skips the chess.com lookup. */
  avatarUrl?: string;
  /** Set false to never look the name up on chess.com (default: look up chess.com-shaped names). */
  lookup?: boolean;
}

const GLYPH: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' };
const ORDER = ['p', 'n', 'b', 'r', 'q'];

/** Load the chess.com profile for `name` (cached), or nothing for local/AI names. */
function usePlayerProfile(name: string, enabled: boolean): PlayerProfile {
  const canLookup = enabled && isLookupableUsername(name);
  const [state, setState] = useState<{ name: string; profile: PlayerProfile }>(() => ({
    name,
    profile: (canLookup && getCachedProfile(name)) || {},
  }));
  useEffect(() => {
    if (!canLookup) return;
    let alive = true;
    fetchPlayerProfile(name).then((profile) => {
      if (alive) setState({ name, profile });
    });
    return () => {
      alive = false;
    };
  }, [name, canLookup]);
  if (!canLookup) return {};
  if (state.name !== name) return getCachedProfile(name) ?? {};
  return state.profile;
}

function isAiName(name: string) {
  return /\b(maia|stockfish|engine|computer|bot)\b/i.test(name);
}

/** Original neutral silhouette avatar. */
function DefaultAvatar() {
  return (
    <svg viewBox="0 0 40 40" className="pp-avatar-svg" aria-hidden>
      <rect width="40" height="40" fill="#5c5a57" />
      <circle cx="20" cy="15" r="7.5" fill="#8b8987" />
      <path d="M6 40c0-8.5 6.3-14 14-14s14 5.5 14 14z" fill="#8b8987" />
    </svg>
  );
}

/** Original robot-knight glyph for AI opponents (Maia). */
function AiAvatar() {
  return (
    <svg viewBox="0 0 40 40" className="pp-avatar-svg" aria-hidden>
      <rect width="40" height="40" fill="#3d5a2a" />
      <path
        d="M13 33h15v-2.5c0-3-1.4-5.4-3.2-7.4l1.6-1.4 1.9 1.7 2.4-2.6-4.2-6.4c-1-1.5-2.7-2.4-4.5-2.4H20l-1.3-2.5-1.6 3.3c-2.7 1.2-4.6 3.9-4.6 7v2.3l3.4-.6 2.6-2.4.4 2.9c-3 1.9-5.9 4.6-5.9 8.9z"
        fill="#cfe8b5"
      />
      <circle cx="21.6" cy="14.4" r="1.4" fill="#3d5a2a" />
      <rect x="10.5" y="33" width="19" height="2.6" rx="1" fill="#cfe8b5" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 20 20" className="pp-clock-icon" aria-hidden>
      <circle cx="10" cy="10" r="7.6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M10 5.6V10l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Name plate above/below the board: avatar, name, rating, title, flag, captured material and clock. */
export function PlayerPlate({ color, name, rating, clock, fen, active, captured, avatarUrl, lookup = true }: Props) {
  const displayName = name || (color === 'w' ? 'White' : 'Black');
  const ai = isAiName(displayName);
  const profile = usePlayerProfile(displayName, lookup && !ai && !avatarUrl);
  const avatar = avatarUrl ?? profile.avatar;
  const flag = flagEmoji(profile.countryCode);

  const [imgFailed, setImgFailed] = useState<string | null>(null);
  const showImg = avatar && imgFailed !== avatar;

  let capPieces: string[] = [];
  let adv = 0;
  if (captured) {
    capPieces = captured.pieces;
    adv = captured.advantage;
  } else if (fen) {
    const mat = materialFromFen(fen);
    capPieces = mat.captured[color];
    adv = color === 'w' ? mat.diff : -mat.diff;
  }
  // Group by piece type, chess.com style (pawns first, overlapping within a group).
  const groups = ORDER.map((t) => capPieces.filter((p) => p === t)).filter((g) => g.length > 0);

  const clockStr = formatClock(clock);
  return (
    <div className={`player-plate pp pp-${color}${active ? ' pp-active' : ''}`}>
      <div className="pp-avatar">
        {showImg ? (
          <img src={avatar} alt="" width={40} height={40} onError={() => setImgFailed(avatar)} referrerPolicy="no-referrer" />
        ) : ai ? (
          <AiAvatar />
        ) : (
          <DefaultAvatar />
        )}
      </div>
      <div className="pp-info">
        <div className="pp-name-row">
          {profile.title ? <span className="pp-title">{profile.title}</span> : null}
          <span className="pp-name" title={displayName}>{displayName}</span>
          {rating ? <span className="pp-rating">({rating})</span> : null}
          {flag ? (
            <span className="pp-flag" role="img" aria-label={profile.countryCode} title={profile.countryCode}>
              {flag}
            </span>
          ) : null}
        </div>
        <div className={`pp-captured pp-captured-${color === 'w' ? 'b' : 'w'}`}>
          {groups.map((g, gi) => (
            <span key={gi} className="pp-cap-group">
              {g.map((p, i) => (
                <span key={i} className="pp-cap-piece">{GLYPH[p]}</span>
              ))}
            </span>
          ))}
          {adv > 0 ? <span className="pp-adv">+{adv}</span> : null}
        </div>
      </div>
      {clockStr ? (
        <div className={`pp-clock pp-clock-${color}${active ? ' active' : ''}`}>
          {active ? <ClockIcon /> : null}
          <span className="pp-clock-time">{clockStr}</span>
        </div>
      ) : null}
    </div>
  );
}
