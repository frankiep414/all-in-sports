import {redirect} from 'next/navigation';
import {isLeagueId} from '../../../lib/winter-leagues';
import LeagueRegistration from './LeagueRegistration';

export default async function Page({searchParams}: {searchParams: Promise<{league?: string; type?: string}>}) {
  const {league, type} = await searchParams;
  if (!isLeagueId(league)) redirect('/compete');
  return <LeagueRegistration league={league} initialType={type === 'team' || type === 'solo' ? type : undefined} />;
}
