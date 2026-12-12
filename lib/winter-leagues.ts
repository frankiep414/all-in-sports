export const leagues = {
  mens: { title: 'Men’s Indoor Soccer League', day: 'Tuesday', date: 'January 5, 2027', startsAt: '2027-01-05T21:30:00-05:00' },
  coed: { title: 'Coed Indoor Soccer League', day: 'Wednesday', date: 'January 6, 2027', startsAt: '2027-01-06T21:30:00-05:00' },
} as const;

export type LeagueId = keyof typeof leagues;
export const leagueIds = Object.keys(leagues) as LeagueId[];
export const isLeagueId = (value: unknown): value is LeagueId => value === 'mens' || value === 'coed';
export const leagueVenue = 'Sofive Carlstadt · 2 Palmer Terrace, Carlstadt, NJ 07072';
export const depositCents = 25000;
export const totalCents = 87500;

export const soloCents = 10500;
