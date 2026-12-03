// Week settings set by the commissioner outside the app (for this preview, where Commish saves
// only on the commish's own device): they apply to everyone until a week's own saved setting
// says otherwise. deadlineIso: when the whole slate locks.
// points: { max } = rank the games as usual, but the top card is worth max and the rest count
// down from it (6 games with max 10 → 10, 9, 8, 7, 6, 5). Default: top = number of games.
export const WEEK_PRESETS = {
  13: { deadlineIso: '2026-11-26T20:00:00-06:00' }, // Hate Week: Thanksgiving Thursday, 8 PM Central
  14: { deadlineIso: '2026-12-04T12:00:00-06:00', points: { max: 10 } } // Conference championships: Friday noon Central; ranked 10 down
};

// The week's points rule, or null for the usual N..1 ranking.
export const pointsRuleFor = week => WEEK_PRESETS[week]?.points || null;

export const withPreset = (week, cfg) => {
  const p = WEEK_PRESETS[week];
  return p ? { ...cfg, deadlineIso: cfg.deadlineIso ?? p.deadlineIso ?? null } : cfg;
};
