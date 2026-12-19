import { ESPN_BASE } from './client.js';
import { cfpPollAtOrBefore } from './rankings.js';
import { SEASON } from '@/config.js';
import { hexColor } from '@/shared/utils/colors.js';
import { formatKickoff, formatTbdDay } from '@/shared/utils/dates.js';
import { simulatedBowls, hasTbdTeam } from './simulatedBowls.js';

// Betting line from ESPN, when they have one (usually just the current week).
// → { spread: 'MICH -3.5', overUnder: 47.5 } or null
// { spread: "IOWA -17.5", overUnder, favorite: team id | null }. The favorite comes from ESPN's
// favorite flags, else the team abbreviation in the spread ("EVEN"/"PK" → no favorite).
function parseLine(odds, competitors = []) {
  if (!odds) return null;
  const spread = odds.details || null;
  const overUnder = odds.overUnder ?? null;
  const [away, home] = competitors;
  let favorite = odds.homeTeamOdds?.favorite ? home?.id : odds.awayTeamOdds?.favorite ? away?.id : null;
  if (!favorite && spread) {
    const text = spread.trim().toUpperCase() + ' ';
    favorite = competitors.find(c => c.abbr && text.startsWith(c.abbr.toUpperCase() + ' '))?.id || null;
  }
  return spread || overUnder != null ? { spread, overUnder, favorite } : null;
}

// "Week" key for the postseason: bowl games (and the CFP bracket, which has its own screen).
export const POSTSEASON = 'bowls';

function parseEvents(events) {
  const seen = new Set();
  return events.filter(event => {
    if (seen.has(event.id)) return false;
    seen.add(event.id);
    return true;
  }).map(event => {
    const competition = event.competitions?.[0];
    const competitors = (competition?.competitors || []).map(e => ({ ...e, team: e.team || { id: '-1', location: 'TBD' } })).map(entry => ({
      id: String(entry.team.id),
      name: entry.team.location || entry.team.displayName || entry.team.shortDisplayName || 'Team',
      homeAway: entry.homeAway || 'away',
      record: entry.records?.find(r => r.type === 'total')?.summary || '',
      color: hexColor(entry.team.color, '#5b5a55'),
      altColor: hexColor(entry.team.alternateColor, null),
      logo: entry.team.logo || '',
      rank: entry.curatedRank?.current || null,
      abbr: entry.team.abbreviation || '',
      conferenceId: entry.team.conferenceId != null ? String(entry.team.conferenceId) : null,
      // Every name ESPN uses for the team — for matching typed names like "UNC".
      altNames: [entry.team.displayName, entry.team.shortDisplayName, entry.team.abbreviation, entry.team.name].filter(Boolean),
      score: entry.score != null && entry.score !== '' ? Number(entry.score) : null,
      winner: entry.winner === true
    })).sort((a, b) => a.homeAway === 'away' ? -1 : b.homeAway === 'away' ? 1 : 0);

    return {
      id: String(event.id),
      date: event.date,
      // Bowl / game name ESPN attaches, e.g. "Rose Bowl" or "CFP First Round" — not its TV
      // time-window notes ("FLEX: 3:30 - 4:30pm OR 6 - 8pm ET start, Iron Bowl" → "Iron Bowl").
      title: gameName(competition?.notes),
      // ESPN hasn't set the kickoff time yet (the date is a placeholder at midnight Eastern).
      timeTbd: event.timeValid === false,
      venue: competition?.venue?.fullName || formatKickoff(event.date),
      status: event.status?.type?.shortDetail || 'Scheduled',
      state: event.status?.type?.state || 'pre',
      completed: event.status?.type?.completed === true,
      line: parseLine(competition?.odds?.[0], competitors),
      // TV network(s), e.g. "ESPN" or "FOX".
      broadcast: competition?.broadcast || competition?.broadcasts?.[0]?.names?.join('/') || competition?.geoBroadcasts?.[0]?.media?.shortName || null,
      situation: parseSituation(competition?.situation),
      competitors
    };
  }).filter(game => game.competitors.length === 2);
}

// ESPN's game notes → the game's name, or null. Drops scheduling notes such as
// "FLEX: 3:30 - 4:30pm OR 6 - 8pm ET start", "NIGHT: 6 - 8pm ET start", "EARLY: Noon - 1pm ET
// start", and keeps what follows ("…, Iron Bowl" → "Iron Bowl").
const TIME_NOTE = /^\s*(flex|night|early|late|afternoon|prime\s*time|primetime|evening|tba|tbd)\b[^,]*?\bstart\b\s*,?\s*/i;
const TIME_ONLY = /^\s*(\w+:\s*)?(noon|\d{1,2}(:\d\d)?\s*(am|pm)?)\b.*\b(et|ct|pt|mt)\b.*$/i;
export function gameName(notes) {
  for (const n of notes || []) {
    const name = (n?.headline || '').replace(TIME_NOTE, '').trim();
    if (name && !TIME_ONLY.test(name)) return name;
  }
  return null;
}

// Live game situation: who has the ball, down & distance, red zone. null when not live.
function parseSituation(s) {
  if (!s || s.possession == null) return null;
  return {
    possession: String(s.possession),
    downDistance: s.downDistanceText || s.shortDownDistanceText || null,
    redZone: s.isRedZone === true
  };
}

// One week's regular-season games. groups: 80 = FBS, 81 = FCS.
// Each game: { id, date, title, venue, status, state, completed, line, competitors: [away, home] }
export async function fetchEspnGames(week, groups = [80]) {
  const results = await Promise.all(groups.map(async groupId => {
    const response = await fetch(`${ESPN_BASE}/scoreboard?limit=500&dates=${SEASON}&seasontype=2&week=${week}&groups=${groupId}`);
    if (!response.ok) throw new Error('Schedule unavailable');
    const data = await response.json();
    return data.events || [];
  }));
  return parseEvents(results.flat());
}

// CFP games (first round through the title game) — they belong to the bracket, not bowl picks.
export function isPlayoffGame(game) {
  return /playoff|cfp|national championship/i.test(game.title || '');
}

// All FBS bowl games (Dec–Jan), without the CFP games.
// The season's bowls from ESPN. Until ESPN posts them (early December), a stand-in slate built
// from this season's teams (simulatedBowls.js), every game marked simulated: true.
export async function fetchBowlGames() {
  let bowls = [];
  try {
    const response = await fetch(`${ESPN_BASE}/scoreboard?limit=300&seasontype=3&dates=${SEASON}1201-${SEASON + 1}0131&groups=80`);
    if (response.ok) bowls = parseEvents((await response.json()).events || []).filter(g => !isPlayoffGame(g));
  } catch (e) { /* not posted / unreachable: simulate below */ }
  // Real once every bowl has its teams; until then, simulated teams fill the TBD spots.
  if (bowls.length && !bowls.some(hasTbdTeam)) return bowls;
  const week = await fetchCurrentWeek();
  if (typeof week !== 'number') return bowls;
  const [fbs, fcs] = await Promise.all([
    fetchEspnGames(week, [80]).catch(() => []),
    fetchEspnGames(week, [81]).catch(() => [])
  ]);
  const prior = week > 1 ? await fetchEspnGames(week - 1, [80]).catch(() => []) : [];
  return simulatedBowls([...fbs, ...prior], fcs, bowls);
}

// Pool weeks from this one on are played on postseason games (CFP rounds and bowls together).
// ESPN keeps the postseason as its own list, so these weeks pull it and the week's slate (the
// sample file or the commissioner) picks which games count. Each pool week also has a date
// window, used if ESPN won't hand over the postseason list in one request.
export const FIRST_POSTSEASON_POOL_WEEK = 15;
const POSTSEASON_POOL_WINDOWS = { 15: ['2026-12-17', '2026-12-27'] };

async function scoreboardEvents(query) {
  const response = await fetch(`${ESPN_BASE}/scoreboard?${query}`);
  if (!response.ok) throw new Error('Schedule unavailable');
  return (await response.json()).events || [];
}

async function fetchPostseasonGames(week) {
  const tries = [
    () => scoreboardEvents('limit=300&seasontype=3&week=1&groups=80'),
    () => scoreboardEvents(`limit=300&seasontype=3&dates=${SEASON}1201-${SEASON + 1}0131&groups=80`)
  ];
  for (const t of tries) {
    const events = await t().catch(() => null);
    if (events?.length) return parseEvents(events);
  }
  // Last resort: one request per day of this pool week's window.
  const [from, to] = POSTSEASON_POOL_WINDOWS[week] || [];
  if (!from) throw new Error('Schedule unavailable');
  const days = [];
  for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
  const lists = await Promise.all(days.map(day => scoreboardEvents(`limit=300&dates=${day}&groups=80`).catch(() => null)));
  if (lists.every(l => l == null)) throw new Error('Schedule unavailable');
  return parseEvents(lists.flat().filter(Boolean));
}

// Games for a week number, or bowl games for POSTSEASON.
export function fetchGamesFor(week, groups) {
  if (week === POSTSEASON) return fetchBowlGames();
  if (typeof week === 'number' && week >= FIRST_POSTSEASON_POOL_WEEK) return fetchPostseasonGames(week);
  if (week === 0) return fetchWeekZero(groups);
  return fetchEspnGames(week, groups);
}

// The pool's Week 0 (the opener games) is split across ESPN's Week 0 and its Week 1 (e.g.
// Howard–Alabama A&M in ESPN's Week 0, Colorado–Georgia Tech in its Week 1), so pull both. The
// commissioner's slate (or the sample picks) decides which games show.
async function fetchWeekZero(groups) {
  const [zero, one] = await Promise.all([fetchEspnGames(0, groups).catch(() => []), fetchEspnGames(1, groups)]);
  const seen = new Set();
  return [...zero, ...one].filter(g => !seen.has(g.id) && seen.add(g.id));
}

// Once the committee has published a CFP poll, ranks come only from it: this week's, or the
// latest earlier one until this week's is out (Tuesday nights). Teams outside it are unranked
// (no AP rank leaking through). Before the first CFP poll: ESPN's own (AP) ranks. Which poll
// was used: rankSourceFor(week).
const rankSource = new Map();
let currentWeekMemo = null;
export function rankSourceFor(week) { return rankSource.get(week) || null; }
export async function applyRankOverlay(gamesList, week) {
  if (typeof week !== 'number') return gamesList;
  // Postseason pool weeks: the ranks ESPN shows on the games (final CFP rankings / seeds).
  if (week >= FIRST_POSTSEASON_POOL_WEEK) { rankSource.set(week, { poll: 'as played', week }); return gamesList; }
  // Past weeks keep the ranks ESPN's scoreboard had for those games (the rankings out that
  // week: AP early on, CFP once it's out) — never today's.
  // (The current week, remembered for 10 minutes so each week's load doesn't re-ask ESPN.)
  if (!currentWeekMemo || Date.now() - currentWeekMemo.at > 600000) currentWeekMemo = { at: Date.now(), p: fetchCurrentWeek() };
  const current = await currentWeekMemo.p;
  if (typeof current === 'number' && week < current) { rankSource.set(week, { poll: 'as played', week }); return gamesList; }
  if (current === POSTSEASON) { rankSource.set(week, { poll: 'as played', week }); return gamesList; }
  const hit = await cfpPollAtOrBefore(week);
  if (!hit) { rankSource.set(week, { poll: 'AP', week }); return gamesList; }
  const map = new Map(hit.poll.ranks.filter(e => e.team?.id).map(e => [String(e.team.id), e.current]));
  gamesList.forEach(game => game.competitors.forEach(c => { c.rank = map.get(String(c.id)) ?? null; }));
  rankSource.set(week, { poll: 'CFP', week: hit.week });
  return gamesList;
}

// ESPN's own status.shortDetail is pre-formatted in Eastern time — fine for a live game's
// clock, wrong for an upcoming kickoff, which should show in the viewer's own timezone.
export function gameStatusLabel(game) {
  if (game.completed) return 'FINAL';
  if (game.state === 'in') return game.status;
  return game.timeTbd ? formatTbdDay(game.date) : formatKickoff(game.date);
}

// Team id of the winner of a finished game, else null.
export function gameWinnerId(game) {
  if (!game.completed) return null;
  const flagged = game.competitors.find(c => c.winner);
  if (flagged) return flagged.id;
  const [a, b] = game.competitors;
  if (a.score == null || b.score == null || a.score === b.score) return null;
  return a.score > b.score ? a.id : b.id;
}

// ESPN's current week: a regular-season week number, POSTSEASON during bowls/CFP, or null.
export async function fetchCurrentWeek() {
  try {
    const response = await fetch(`${ESPN_BASE}/scoreboard?groups=80&limit=1`);
    if (!response.ok) return null;
    const data = await response.json();
    if (data.season?.type === 3) return FIRST_POSTSEASON_POOL_WEEK; // the pool's postseason picks week
    return data.season?.type === 2 && data.week?.number ? data.week.number : null;
  } catch (e) {
    return null;
  }
}
