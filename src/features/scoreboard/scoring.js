import { getAllPicksForWeek } from '@/services/data/index.js';
import { REPLAY_WEEK } from '@/config.js';
import { fetchGamesFor, applyRankOverlay, gameWinnerId } from '@/services/espn/index.js';
import { replayGames, loadReplaySummaries } from '@/services/espn/replay.js';
import { samplePicksForWeek, sampleFileWeeks } from '@/features/picks/sample/samplePicks.js';
import mock from './mockScores.json';

// Weekly scores come from mockScores.json (recorded/reconciled weeks 0–10, made-up Week 11)
// until there's a real engine scoring every player's picks against results. Weeks not in the
// file show who has submitted picks so far.

// Players kept out of the standings (their picks and scores stay in the data). Chat GPT, a test
// player from this preview, goes in here when a week wraps up so the people in the pool get
// credit for their wins: new Set(['chat gpt']). Empty = everyone ranked.
const HIDDEN_FROM_STANDINGS = new Set([]);
const shown = row => !HIDDEN_FROM_STANDINGS.has(String(row.user_name ?? row).toLowerCase());

export const SEASON_ROSTER = mock.players.map(p => p.name).filter(shown);
const mockWeek = week => mock.weeks.find(w => w.week === week);

// { possible, isSample } for the week's header, or null if the file doesn't have it.
export function weekInfo(week) {
  const w = mockWeek(week);
  return w ? { possible: w.possiblePoints, isSample: w.standings.some(s => s.isMock) } : null;
}

// ---- The test replay week scores itself live ----
// Everyone's picks from the sample file, scored against the replayed games that have gone
// final so far — so the scoreboard climbs as games finish. (The evening re-run of the morning
// games isn't special-cased: those games read as not started until they replay.)
let replayRaw = null;
async function replayedGames() {
  replayRaw ||= fetchGamesFor(REPLAY_WEEK, [80, 81])
    .then(gs => applyRankOverlay(gs, REPLAY_WEEK))
    .then(async gs => { await loadReplaySummaries(gs); return gs; })
    .catch(e => { replayRaw = null; throw e; });
  return replayGames(await replayRaw);
}

// Weeks scored live from picks instead of recorded scores: the test replay week, and any week
// whose recorded scores are only a placeholder (Week 11 until it's played) — so its points come
// in as games actually finish instead of showing made-up totals.
export const isLiveScoredWeek = week =>
  (REPLAY_WEEK != null && week === REPLAY_WEEK) || mockWeek(week)?.status === 'mock_upcoming';

// { rows: [{ user_name, score, entered }], final, total } — final = games finished so far.
// Picks: everyone's from the sample file (hidden weeks show none until they open), with any
// picks saved in the app taking their place.
async function replayRecords(week = REPLAY_WEEK) {
  const games = week === REPLAY_WEEK ? await replayedGames() : await fetchGamesFor(week, [80, 81]);
  const sample = await samplePicksForWeek(week, games);
  const slate = sample ? games.filter(g => sample.gameIds.includes(g.id)) : [];
  const winners = new Map(slate.map(g => [g.id, gameWinnerId(g)]).filter(([, w]) => w));
  const norm = s => s.trim().toLowerCase();
  const names = new Map(SEASON_ROSTER.map(n => [norm(n), n]));
  sample?.ballots.forEach(b => { if (!names.has(norm(b.user_name))) names.set(norm(b.user_name), b.user_name); });
  const saved = new Map((await getAllPicksForWeek(week).catch(() => [])).map(e => [norm(e.user_name), e]));
  saved.forEach(e => { if (!names.has(norm(e.user_name))) names.set(norm(e.user_name), e.user_name); });
  const rows = [...names.entries()].map(([key, name]) => {
    const fromFile = sample?.ballots.get(key);
    // Real pool-sheet ballots win; app-saved picks stand in for anyone else (or mock ballots).
    const ballot = fromFile && !fromFile.isMock ? fromFile : saved.get(key) || fromFile;
    if (!ballot) return { user_name: name, score: 0, entered: false };
    let score = 0;
    Object.entries(ballot.picks).forEach(([gid, p]) => { if (winners.get(gid) === p.winner) score += Number(p.confidence) || 0; });
    return { user_name: name, score, entered: true };
  });
  return { rows, final: winners.size, total: slate.length };
}

// Live progress line for the replay week: { final, total } or null.
export async function replayProgress(week) {
  if (!isLiveScoredWeek(week)) return null;
  const { final, total } = await replayRecords(week);
  return { final, total, replay: week === REPLAY_WEEK };
}

// Players in the picks file with no recorded score that week (added after the sheet, like
// Chat GPT): scored here from their picks against ESPN's finals. Cached per week.
const unrecordedCache = new Map();
function unrecordedRows(week, recorded) {
  if (!unrecordedCache.has(week)) unrecordedCache.set(week, (async () => {
    const fileWeek = (await sampleFileWeeks()).find(w => w.week === week);
    const have = new Set(recorded.map(r => r.user_name.toLowerCase()));
    const extra = (fileWeek?.ballots || []).filter(b => b.entered && b.picks.length && !have.has(b.playerName.toLowerCase()));
    if (!extra.length) return [];
    const games = await fetchGamesFor(week, [80, 81]);
    const sample = await samplePicksForWeek(week, games);
    const winners = new Map(games.map(g => [g.id, gameWinnerId(g)]).filter(([, w]) => w));
    return extra.map(b => {
      const entry = sample?.ballots.get(b.playerName.toLowerCase());
      let score = 0;
      Object.entries(entry?.picks || {}).forEach(([gid, p]) => { if (winners.get(gid) === p.winner) score += Number(p.confidence) || 0; });
      return { user_name: b.playerName, score, entered: true };
    });
  })().catch(e => { unrecordedCache.delete(week); return []; }));
  return unrecordedCache.get(week);
}

function recordedRows(week) {
  const w = mockWeek(week);
  return w ? w.standings.map(s => ({ user_name: s.userName, score: s.weeklyScore, entered: s.entered })) : null;
}

async function weekRows(week, includeHidden = false) {
  const keep = rows => (rows && !includeHidden ? rows.filter(shown) : rows);
  if (isLiveScoredWeek(week)) {
    try { return keep((await replayRecords(week)).rows); } catch (e) { /* ESPN unreachable → recorded scores */ }
  }
  const rows = recordedRows(week);
  return rows ? keep([...rows, ...await unrecordedRows(week, rows)]) : null;
}

// Rows: { user_name, score, entered } — entered === false means they didn't play that week.
export async function recordsForWeek(week) {
  const scored = await weekRows(week);
  if (scored) return scored;
  const picks = await getAllPicksForWeek(week);
  const submitted = new Set(picks.map(p => p.user_name));
  const rows = picks.filter(shown).map(p => ({ user_name: p.user_name, score: undefined, submitted: true }));
  SEASON_ROSTER.filter(n => !submitted.has(n)).forEach(n => rows.push({ user_name: n, score: undefined, submitted: false }));
  return rows;
}

// Season totals through a week (sum of every scored week up to it). includeHidden: also total
// players kept out of the standings (for showing their own season on Picks).
// Weeks that don't count toward season totals for anyone (Week 14: only two players got picks
// in). Their weekly scores still show on the Weekly view.
export const EXCLUDED_FROM_TOTALS = new Set([14]);

export async function computeOverallStandings(throughWeek, { includeHidden = false } = {}) {
  const totals = new Map(SEASON_ROSTER.map(name => [name, { user_name: name, score: 0 }]));
  for (const w of mock.weeks.filter(w => w.week <= throughWeek && !EXCLUDED_FROM_TOTALS.has(w.week))) {
    const rows = await weekRows(w.week, includeHidden);
    rows.forEach(s => {
      const entry = totals.get(s.user_name) || { user_name: s.user_name, score: 0 };
      entry.score += Number(s.score) || 0;
      totals.set(s.user_name, entry);
    });
  }
  return [...totals.values()];
}

// Ties share a rank: 486, 486, 484 → 1, 1, 3.
export function rankOf(score, allScores) {
  return 1 + allScores.filter(s => s > score).length;
}

export function rankMap(records) {
  const scores = records.map(r => r.score ?? -1);
  return new Map(records.map(r => [r.user_name, rankOf(r.score ?? -1, scores)]));
}

// ---- Weekly view: record, points and max for each player ----
// Rows: { user_name, entered, points, wins, losses, max, mock }. Points are the week's score
// (same as the overall view uses); W–L comes from each pick against ESPN's finals; max is points
// plus the confidence still riding on games that aren't final. mock = the ballot is made-up sample
// data, so there's no real record to show.
export async function weeklyDetail(week) {
  const rows = (await recordsForWeek(week)) || [];
  const games = week === REPLAY_WEEK ? await replayedGames() : await fetchGamesFor(week, [80, 81]).catch(() => []);
  const sample = await samplePicksForWeek(week, games).catch(() => null);
  const slate = sample ? games.filter(g => sample.gameIds.includes(g.id)) : [];
  const winners = new Map(slate.map(g => [g.id, gameWinnerId(g)]));
  const norm = s => s.trim().toLowerCase();
  const saved = new Map((await getAllPicksForWeek(week).catch(() => [])).map(e => [norm(e.user_name), e]));
  return rows.map(r => {
    const key = norm(r.user_name);
    const fromFile = sample?.ballots.get(key);
    const ballot = fromFile && !fromFile.isMock ? fromFile : saved.get(key) || fromFile;
    const entered = r.entered !== false && r.score !== undefined && !!ballot;
    let wins = 0, losses = 0, pending = 0;
    Object.entries(ballot?.picks || {}).forEach(([gid, p]) => {
      if (!winners.has(gid)) return;
      const w = winners.get(gid);
      if (!w) pending += Number(p.confidence) || 0;
      else if (w === p.winner) wins++;
      else losses++;
    });
    const points = Number(r.score) || 0;
    return { user_name: r.user_name, entered, points, wins, losses, max: points + pending, mock: !!ballot?.isMock };
  });
}
