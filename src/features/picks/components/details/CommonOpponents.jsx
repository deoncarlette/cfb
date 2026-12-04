import { useEffect, useState } from 'react';
import { commonOpponents, headToHead } from '@/services/espn/index.js';
import { CompareRows } from './CompareRows.jsx';

// Opponents both teams have played this season, each side's result against them:
// "W 31–17" (their score first). Played twice → both results.
const Result = ({ games }) => (
  <span className="co-results">
    {games.map((g, i) => <span key={i} className={'co-res ' + (g.won ? 'w' : 'l')}>{g.won ? 'W' : 'L'} {g.us}–{g.them}</span>)}
  </span>
);

export function CommonOpponents({ game }) {
  const [rows, setRows] = useState(null);
  const [a, h] = game.competitors;
  useEffect(() => {
    let alive = true;
    commonOpponents(a.id, h.id).then(r => alive && setRows(r)).catch(() => alive && setRows([]));
    return () => { alive = false; };
  }, [a.id, h.id]);
  if (!rows?.length) return null;
  return <CompareRows title="Common opponents" rows={rows.map(r => ({ label: r.opp.name, away: <Result games={r.away} />, home: <Result games={r.home} /> }))} />;
}

// Games the two teams already played against each other this season, each side's result
// ("W 31–17" from the away team, "L 17–31" from the home team), labeled by date.
export function HeadToHead({ game }) {
  const [rows, setRows] = useState(null);
  const [a, h] = game.competitors;
  useEffect(() => {
    let alive = true;
    headToHead(a.id, h.id).then(r => alive && setRows(r)).catch(() => alive && setRows([]));
    return () => { alive = false; };
  }, [a.id, h.id]);
  if (!rows?.length) return null;
  const day = d => new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return (
    <CompareRows title="Head to head" rows={rows.map(g => ({
      label: day(g.date),
      away: <Result games={[g]} />,
      home: <Result games={[{ won: !g.won, us: g.them, them: g.us }]} />
    }))} />
  );
}
