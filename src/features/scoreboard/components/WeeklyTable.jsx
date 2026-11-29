import { navigate } from '@/shared/nav.js';
import { useStoredState } from '@/shared/hooks/useStoredState.js';
import { rankOf } from '../scoring.js';

// This week only: rank, player, W–L, points, and max (points + what's still riding on games
// that aren't final). Tap Record (wins), Points or Max to sort by it — ties fall back to points,
// then max, then wins — and the rank follows the sort. Players who sat out go last with dashes.
// Tap a name to see that player's picks for the week.
export function WeeklyTable({ week, rows }) {
  const played = rows.filter(r => r.entered);
  const [sortBy, setSortBy] = useStoredState('scoreboard-weekly-sort', 'points', 'session');
  const value = r => (sortBy === 'wins' ? (r.mock ? -1 : r.wins) : sortBy === 'max' ? r.max : r.points);
  const sorted = [...played].sort((a, b) => value(b) - value(a) || b.points - a.points || b.max - a.max || b.wins - a.wins || a.user_name.localeCompare(b.user_name));
  const vals = sorted.map(value);
  const SortHead = ({ id, children }) => (
    <th className="num-h" aria-sort={sortBy === id ? 'descending' : 'none'}>
      <button type="button" className={'sort-btn' + (sortBy === id ? ' active' : '')} onClick={() => setSortBy(id)}>
        {children}<span className="sort-caret" aria-hidden="true">▾</span>
      </button>
    </th>
  );
  const out = rows.filter(r => !r.entered).sort((a, b) => a.user_name.localeCompare(b.user_name));
  const open = name => { navigate({ tab: 'picks', week, player: name }); window.scrollTo(0, 0); };

  return (
    <table className="board standings weekly">
      <thead>
        <tr><th>Player</th><SortHead id="wins">Record</SortHead><SortHead id="points">Points</SortHead><SortHead id="max">Max</SortHead></tr>
      </thead>
      <tbody>
        {sorted.map(r => (
          <tr key={r.user_name}>
            <td>
              <span className="rank">{sortBy === 'wins' && r.mock ? '–' : rankOf(value(r), vals)}</span>
              <button type="button" className="player-link" onClick={() => open(r.user_name)}>{r.user_name}</button>
            </td>
            <td className={'num record' + (sortBy === 'wins' ? ' sorted' : '')}>{r.mock || r.wins + r.losses === 0 ? '—' : `${r.wins}–${r.losses}`}</td>
            <td className={'num pts' + (sortBy === 'points' ? ' sorted' : '')}>{r.points}</td>
            <td className={'num max' + (r.max === r.points ? ' done' : '') + (sortBy === 'max' ? ' sorted' : '')}>{r.max}</td>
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
