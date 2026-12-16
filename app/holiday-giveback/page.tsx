import Link from 'next/link';
import Registration from './registration';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Holiday Giveback Cup | All In Sports',
  description: 'Coed and Men’s indoor 5v5 at SoFive Meadowlands on December 26. Bring toys for Eva’s Village.',
  openGraph: { images: ['https://allinsportsnj.com/holiday-giveback-divisions.webp'] }
};

export default async function HolidayGivebackPage({ searchParams }: { searchParams: Promise<{payment?: string}> }) {
  const cancelled = (await searchParams).payment === 'cancelled';
  const open = Date.now() < Date.parse('2026-12-26T09:00:00-05:00');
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
