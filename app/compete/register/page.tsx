import {redirect} from 'next/navigation';
import {isLeagueId} from '../../../lib/winter-leagues';
import LeagueRegistration from './LeagueRegistration';

export default async function Page({searchParams}: {searchParams: Promise<{league?: string}>}) {
  const {league} = await searchParams;
  if (!isLeagueId(league)) redirect('/compete');
  return <LeagueRegistration league={league} />;
}
