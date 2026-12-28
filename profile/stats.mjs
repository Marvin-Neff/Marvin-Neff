const DAY = 86_400_000;

// days: [{ date: 'YYYY-MM-DD', count }], ascending, last entry = today
export function streaks(days) {
  const none = { length: 0, start: null, end: null };
  let run = none, longest = none, previous = none;
  for (const { date, count } of days) {
    previous = run;
    run = count ? { length: run.length + 1, start: run.start ?? date, end: date } : none;
    if (run.length > longest.length) longest = run;
  }
  // A day without commits so far does not end the streak until it is over.
  return { longest, current: run.length ? run : previous };
}

// Largest remainder, so the squares always add up to exactly 100.
export function toHundred(entries) {
  const total = entries.reduce((sum, e) => sum + e.size, 0);
  if (!total) return [];
  const out = entries.map((e) => ({ ...e, exact: (e.size / total) * 100, squares: Math.floor((e.size / total) * 100) }));
  let left = 100 - out.reduce((sum, e) => sum + e.squares, 0);
  for (const e of out.toSorted((a, b) => b.exact - b.squares - (a.exact - a.squares))) if (left-- > 0) e.squares++;
  return out.map(({ exact, ...e }) => e);
}

export function sampleData() {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const start = Date.UTC(2026, 0, 4);
  const days = Array.from({ length: 364 }, (_, i) => {
    const count = random() < 0.4 ? 0 : Math.ceil(random() * 12);
    return { date: new Date(start + i * DAY).toISOString().slice(0, 10), count, level: Math.ceil(count / 3) };
  });
  return {
    sample: true,
    total: days.reduce((sum, d) => sum + d.count, 0),
    days,
    commits: 480, pullRequests: 32, issues: 18, stars: 12, repos: 14,
    languages: [
      { name: 'PHP', color: '#4F5D95', size: 52 },
      { name: 'TypeScript', color: '#3178c6', size: 30 },
      { name: 'CSS', color: '#663399', size: 18 },
    ],
  };
}
