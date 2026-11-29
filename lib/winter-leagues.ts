export const leagues = {
  mens: { title: 'Men’s Indoor Soccer League', day: 'Tuesday', date: 'December 15, 2026', startsAt: '2026-12-15T21:30:00-05:00' },
  coed: { title: 'Coed Indoor Soccer League', day: 'Wednesday', date: 'December 16, 2026', startsAt: '2026-12-16T21:30:00-05:00' },
} as const;

export type LeagueId = keyof typeof leagues;
export const leagueIds = Object.keys(leagues) as LeagueId[];
export const isLeagueId = (value: unknown): value is LeagueId => value === 'mens' || value === 'coed';
export const leagueVenue = 'Sofive Carlstadt · 2 Palmer Terrace, Carlstadt, NJ 07072';
export const depositCents = 25000;
export const totalCents = 87500;

export const soloCents = 10500;
