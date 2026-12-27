import Link from 'next/link';
import Registration from './registration';
import { leagues } from '../../lib/winter-leagues';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Holiday Giveback Cup | All In Sports',
  description: '12 teams, one community. Meet TNLU and Gooners FC, the 2026 Holiday Giveback Cup champions, and celebrate a day of soccer and giving back.',
  openGraph: { images: ['https://allinsportsnj.com/holiday-giveback-2026-champions.webp'] }
};

export default async function HolidayGivebackPage({ searchParams }: { searchParams: Promise<{payment?: string}> }) {
  const cancelled = (await searchParams).payment === 'cancelled';
  const open = Date.now() < Date.parse('2026-12-26T09:00:00-05:00');
  if (!open) {
    const winners = [
      { team: 'TNLU', division: 'Coed champions', image: '/history/2026-holiday-giveback-coed-tnlu.webp', accent: '#73e7c5' },
      { team: 'Gooners FC', division: 'Men’s champions', image: '/history/2026-holiday-giveback-mens-gooners-fc.webp', accent: '#ffe098' },
    ];
    const upcomingLeagues = Object.values(leagues).filter(league => Date.now() < Date.parse(league.startsAt));
    return (
      <main style={{minHeight:'100vh',background:'linear-gradient(155deg,#073729,#070e11 70%)',color:'#f7faf8',padding:'clamp(20px,4vw,54px)',lineHeight:1.55}}>
        <div style={{maxWidth:1080,margin:'auto'}}>
          <Link href="/events" style={{color:'#ffe098',fontWeight:700}}>← All In Sports events</Link>
          <p style={{margin:'32px 0 8px',letterSpacing:2,fontSize:13,fontWeight:800,color:'#73e7c5'}}>ALL IN SPORTS × BEYOND THE STRIDES</p>
          <h1 style={{fontSize:'clamp(36px,7vw,76px)',lineHeight:1.05,margin:'10px 0 16px'}}>Holiday Giveback Cup</h1>
          <p style={{fontSize:'clamp(14px,2vw,19px)',color:'#c0d5cf',fontWeight:700}}>December 26, 2026 · SoFive Meadowlands</p>
          <p style={{display:'inline-block',borderRadius:100,background:'#1a4d3b',color:'#b8f8dc',fontWeight:800,letterSpacing:1,padding:'8px 16px',fontSize:13}}>EVENT COMPLETE · REGISTRATION CLOSED</p>
          <section style={{margin:'30px 0 34px'}}>
            <h2 style={{color:'#ffe098',fontSize:'clamp(26px,4vw,42px)',lineHeight:1.15,margin:'0 0 10px'}}>12 teams. One community.</h2>
            <p style={{fontSize:'clamp(16px,2vw,21px)',color:'#c0d5cf',maxWidth:780,margin:0}}>Thank you to every player, team and toy donor, and to Beyond the Strides for helping make the day special.</p>
          </section>
          <section aria-labelledby="cup-champions">
            <h2 id="cup-champions" style={{fontSize:'clamp(22px,3vw,30px)',fontWeight:900,margin:'0 0 18px'}}>Meet the champions</h2>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(260px,100%),1fr))',gap:16}}>
              {winners.map(winner => (
                <article key={winner.team} style={{border:'1px solid '+winner.accent,borderRadius:16,overflow:'hidden',background:'#0b1a1e',minWidth:0}}>
                  <img src={winner.image} alt={winner.team+' celebrating their Holiday Giveback Cup championship'} width={900} height={650} style={{display:'block',width:'100%',height:'auto'}}/>
                  <div style={{padding:'18px 20px 22px'}}>
                    <p style={{color:winner.accent,fontWeight:900,fontSize:13,textTransform:'uppercase',letterSpacing:1.2,margin:'0 0 5px'}}>{winner.division}</p>
                    <h3 style={{fontSize:'clamp(24px,4vw,36px)',margin:0,lineHeight:1.2}}>{winner.team}</h3>
                  </div>
                </article>
              ))}
            </div>
            <Link href="/history" style={{display:'block',marginTop:24,padding:'15px 22px',borderRadius:12,background:'#ffe098',color:'#091916',fontWeight:900,textDecoration:'none'}}>VIEW ALL IN HISTORY →</Link>
          </section>
          <section style={{marginTop:44,borderTop:'1px solid #285344',paddingTop:28}} aria-labelledby="next-leagues">
            <p style={{fontSize:13,letterSpacing:1.5,fontWeight:900,color:'#73e7c5',margin:'0 0 8px'}}>KEEP THE MOMENTUM GOING</p>
            <h2 id="next-leagues" style={{fontSize:'clamp(24px,4vw,36px)',margin:'0 0 12px'}}>{upcomingLeagues.length ? 'January Indoor Leagues' : 'Explore All In Sports leagues'}</h2>
            {upcomingLeagues.map(league => <p key={league.title} style={{fontWeight:700,margin:'6px 0'}}>{league.title} · {league.date}</p>)}
            {upcomingLeagues.length > 0 && <p style={{color:'#c0d5cf',margin:'10px 0'}}>SoFive Meadowlands · 9:30–11 PM</p>}
            <Link href="/compete" style={{display:'block',marginTop:18,padding:'14px 22px',borderRadius:12,border:'1px solid #73e7c5',color:'#73e7c5',fontWeight:900,textDecoration:'none'}}>EXPLORE LEAGUES →</Link>
          </section>
        </div>
      </main>
    );
  }
  return <main style={{minHeight:'100vh',background:'linear-gradient(155deg,#073729,#070e11 70%)',color:'white',padding:'clamp(18px,4vw,54px)',lineHeight:1.55}}>
    <div style={{maxWidth:1080,margin:'auto'}}>
      <Link href="/events" style={{color:'#ffe098'}}>← All In Sports events</Link>
      <p style={{marginTop:30,letterSpacing:2,fontSize:13,fontWeight:800}}>ALL IN SPORTS × BEYOND THE STRIDES</p>
      <h1 style={{fontSize:'clamp(36px,7vw,80px)',lineHeight:1.05,margin:'10px 0 24px'}}>Holiday Giveback Cup</h1>
      <div style={{display:'flex',flexWrap:'wrap',gap:'clamp(20px,4vw,48px)'}}>
        <section style={{flex:'1 1 370px',minWidth:0}}>
          <h2 style={{color:'#ffe098',lineHeight:1.2}}>Coed and Men’s indoor 5v5 · $2,000 cash prize</h2>
          <p><strong>Saturday, December 26, 2026 · 9 AM–1 PM ET</strong><br/>SoFive Meadowlands · 2 Palmer Terrace, Carlstadt, NJ 07072</p>
          <p>Up to 10 players per team. Three games guaranteed. Every game is recorded, with stats and player ratings provided.</p>
          <p>We ask each team to bring toys to donate to Eva’s Village.</p>
          {open ? <>
            <h2 id="register" style={{marginTop:24}}>Register a team or play solo</h2>
            {cancelled && <p role="status">Checkout canceled. Your spot is still unreserved.</p>}
            <Registration/>
          </> : <p>Registration has closed.</p>}
        </section>
        <a href="/holiday-giveback-divisions.webp" style={{flex:'1 1 340px',minWidth:0,alignSelf:'flex-start'}}>
          <img src="/holiday-giveback-divisions.webp" alt="Holiday Giveback Cup tournament and toy drive flyer. Open full size." style={{width:'100%',borderRadius:16}}/>
        </a>
      </div>
    </div>
  </main>;
}
