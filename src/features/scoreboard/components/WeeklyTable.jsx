import { navigate } from '@/shared/nav.js';
import { rankOf } from '../scoring.js';

// This week only: rank, player, W–L, points, and max (points + what's still riding on games
// that aren't final). Sorted by points, then max. Players who sat out go last with dashes.
// Tap a name to see that player's picks for the week.
export function WeeklyTable({ week, rows }) {
  const played = rows.filter(r => r.entered);
  const sorted = [...played].sort((a, b) => b.points - a.points || b.max - a.max || a.user_name.localeCompare(b.user_name));
  const out = rows.filter(r => !r.entered).sort((a, b) => a.user_name.localeCompare(b.user_name));
  const pts = sorted.map(r => r.points);
  const open = name => { navigate({ tab: 'picks', week, player: name }); window.scrollTo(0, 0); };

  return (
    <table className="board standings weekly">
      <thead>
        <tr><th>Player</th><th className="num-h">Record</th><th className="num-h">Points</th><th className="num-h">Max</th></tr>
      </thead>
      <tbody>
        {sorted.map(r => (
          <tr key={r.user_name}>
            <td>
              <span className="rank">{rankOf(r.points, pts)}</span>
              <button type="button" className="player-link" onClick={() => open(r.user_name)}>{r.user_name}</button>
            </td>
            <td className="num record">{r.mock || r.wins + r.losses === 0 ? '—' : `${r.wins}–${r.losses}`}</td>
            <td className="num sorted">{r.points}</td>
            <td className={'num max' + (r.max === r.points ? ' done' : '')}>{r.max}</td>
          </tr>
        ))}
        {out.map(r => (
          <tr key={r.user_name}>
            <td><span className="rank">–</span><button type="button" className="player-link" onClick={() => open(r.user_name)}>{r.user_name}</button></td>
            <td className="num sat-out">—</td><td className="num sat-out">—</td><td className="num sat-out">—</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
