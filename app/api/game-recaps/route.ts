import { createClient } from '@supabase/supabase-js';
import { archiveEnd, type Recap } from '../../../lib/game-recaps';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return Response.json({ error: 'Recaps unavailable.' }, { status: 503 });

  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const sessions = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await db.from('player_air_sessions')
        .select('id,player_id,session_date,source_label,air_rating,fixtures_played,goals,assists,saves,shots,shots_on_target,passes_completed,passes_attempted,key_passes,tackles,interceptions,players(full_name)')
        .eq('rating_status', 'confirmed')
        .gt('session_date', archiveEnd)
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      sessions.push(...data);
      if (data.length < pageSize) break;
    }

    const bySession = new Map<string, Recap>();
    for (const row of sessions) {
      if (row.air_rating == null || !Number.isFinite(Number(row.air_rating))) continue;
      const label = row.source_label ?? '';
      if (/excluded from published leaderboard/i.test(label)) continue;
      const kind = /\bcoed\b/i.test(label) ? 'Coed' : /\bmen\b/i.test(label) ? "Men's" : 'Open';
      const sessionKey = row.session_date + ':' + kind;
      const recap = bySession.get(sessionKey) ?? {
        date: row.session_date, kind, players: [], keepers: [], thresholds: [9, 8, 7, 6], metrics: Object.create(null),
      };
      const player = Array.isArray(row.players) ? row.players[0] : row.players;
      const name = player?.full_name?.trim() || 'Player ' + row.player_id;
      const air = Number(row.air_rating);
      if (/\b(?:gk|goalkeeper)\b/i.test(label)) {
        recap.keepers.push([name, air, row.fixtures_played, row.saves]);
      } else {
        recap.players.push([name, air, row.fixtures_played, row.goals, row.assists]);
        recap.metrics![name] = [
          row.shots, row.shots_on_target, row.passes_completed, row.passes_attempted,
          row.key_passes, row.tackles, row.interceptions,
        ];
      }
      bySession.set(sessionKey, recap);
    }

    const recaps = [...bySession.values()].sort((a, b) =>
      b.date.localeCompare(a.date) || (a.kind ?? '').localeCompare(b.kind ?? ''),
    );
    for (const recap of recaps) {
      recap.players.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      recap.keepers.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    }
    return Response.json({ recaps }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Game recaps lookup failed', error);
    return Response.json({ error: 'Recaps unavailable.' }, { status: 503 });
  }
}
