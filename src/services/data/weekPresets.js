// Week settings set by the commissioner outside the app (for this preview, where Commish saves
// only on the commish's own device): they apply to everyone until a week's own saved setting
// says otherwise. deadlineIso: when the whole slate locks.
// points: how confidence works that week. Default (none) = rank the games 1..N, each value once.
// { max: 10 } = give each game 1–max points, each value at most once (more values than games).
// { max: 10, repeat: true } = the same, but values can repeat.
export const WEEK_PRESETS = {
  13: { deadlineIso: '2026-11-26T20:00:00-06:00' }, // Hate Week: Thanksgiving Thursday, 8 PM Central
  14: { deadlineIso: '2026-12-04T12:00:00-06:00', points: { max: 10 } } // Conference championships: Friday noon Central; 1–10, each number once
};

// The week's points rule, or null for the usual 1..N ranking.
export const pointsRuleFor = week => WEEK_PRESETS[week]?.points || null;

export const withPreset = (week, cfg) => {
  const p = WEEK_PRESETS[week];
  return p ? { ...cfg, deadlineIso: cfg.deadlineIso ?? p.deadlineIso ?? null } : cfg;
};
