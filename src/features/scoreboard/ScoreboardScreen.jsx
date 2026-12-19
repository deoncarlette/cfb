import { useWeekSelector } from '@/shared/hooks/useWeekSelector.js';
import { Centered } from '@/shared/components/Centered.jsx';
import { WeekSelect } from '@/shared/components/WeekSelect.jsx';
import { useStandings } from './hooks/useStandings.js';
import { weekInfo } from './scoring.js';
import { StandingsTable } from './components/StandingsTable.jsx';
import { ReplayScheduleToggle } from '@/shared/components/ReplayScheduleToggle.jsx';
import { Segmented } from '@/shared/components/Segmented.jsx';
import { useStoredState } from '@/shared/hooks/useStoredState.js';
import { useWeeklyDetail } from './hooks/useWeeklyDetail.js';
import { WeeklyTable } from './components/WeeklyTable.jsx';

export function ScoreboardScreen() {
  const sel = useWeekSelector(1);
  // Postseason isn't on the scoreboard yet (see README: how bowls/CFP points combine is TBD),
  // so it shows the last regular-season week.
  const week = typeof sel.week === 'number' ? sel.week : 15;
  const { setWeek } = sel;
  const currentWeek = typeof sel.currentWeek === 'number' ? sel.currentWeek : null;
  const weeks = sel.weeks.filter(w => typeof w === 'number');
  const { weeklyRecords, overallRecords, priorRanks, progress, loading } = useStandings(week);
  // Only weeks that have happened (through the current one).
  const shownWeeks = currentWeek == null ? weeks : weeks.filter(w => w <= currentWeek);
  const info = weekInfo(week);
  // Overall: season standings (with this week's points). Weekly: this week's record, points, max.
  const [view, setView] = useStoredState('scoreboard-view', 'overall', 'session');
  const weeklyRows = useWeeklyDetail(week, view === 'weekly');

  return (
    <div className="pad">
      <div className="panel">
        <h2>Scoreboard</h2>
        <WeekSelect week={week} weeks={shownWeeks} onChange={setWeek} />
        <Segmented className="scoreboard-view" label="Scoreboard view" value={view} onChange={setView}
          options={[['overall', 'Overall'], ['weekly', 'Weekly']]} />
        {progress
          ? (
            <div className="sample-note">
              {progress.replay ? `Week ${week} is the test replay: points` : `Week ${week} points`} come in as games finish ({progress.final} of {progress.total} final). Updates every 30 seconds.
              {progress.replay && <ReplayScheduleToggle />}
            </div>
          )
          : info?.isSample && <p className="sample-note">Week {week} scores are sample data — these games aren't final yet.</p>}
        {view === 'weekly' ? (
          <>
            <p className="muted small">
              Week {week} only{info?.possible ? ` (out of ${info.possible})` : ''}. Record is picks right–wrong on finished games; Max adds every point still riding on games that aren't final.
            </p>
            {weeklyRows == null ? <Centered>Loading…</Centered> : <WeeklyTable week={week} rows={weeklyRows} />}
          </>
        ) : (
          <>
            <p className="muted small">
              Wk {week} is this week's points{info?.possible ? ` (out of ${info.possible})` : ''}. Total is the season through Week {week}{week > 0 ? `; arrows show the change since Week ${week - 1}` : ''}.{week >= 14 ? ' Week 14 doesn’t count toward totals.' : ''}
            </p>
            {loading ? <Centered>Loading…</Centered> : (
              <StandingsTable week={week} weeklyRecords={weeklyRecords} overallRecords={overallRecords} priorRanks={week > 0 ? priorRanks : null} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
