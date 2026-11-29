export const archiveEnd = '2026-11-17';

export type Player = [name: string, air: number, games: number | null, goals: number | null, assists: number | null];
export type Keeper = [name: string, air: number, games: number | null, saves: number | null];
export type Metrics = Record<string, (number | null)[]>;

export type Recap = {
  date: string;
  kind?: string;
  players: Player[];
  keepers: Keeper[];
  thresholds: number[];
  metrics?: Metrics;
};
