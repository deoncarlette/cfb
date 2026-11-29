import { useEffect, useState } from 'react';
import { weeklyDetail, isLiveScoredWeek } from '../scoring.js';

const REFRESH_MS = 30 * 1000;

// Rows for the Weekly view (see weeklyDetail). Loads only while that view is showing, and
// refreshes every 30 seconds while the week is being scored live.
export function useWeeklyDetail(week, active) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setRows(null);
    const load = () => weeklyDetail(week).then(r => { if (!cancelled) setRows(r); }).catch(() => { if (!cancelled) setRows([]); });
    load();
    const id = isLiveScoredWeek(week) ? setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS) : null;
    return () => { cancelled = true; if (id) clearInterval(id); };
  }, [week, active]);
  return rows;
}
