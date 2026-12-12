
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock3,
  MapPin,
  Trophy,
  Users,
  Heart,
} from 'lucide-react';

export default function PlayForCarmitaPage() {
  return (
    <main className="carmitaPage">

      {/* SAME ALL IN NAV LANGUAGE */}
      <nav className="nav">
        <div className="navInner">
          <a className="brand" href="/">
            <img src="/all-in-sports-future.png" alt="All In Sports" />
          </a>

          <div className="navLinks">
            <a href="/#play">Play</a>
            <a href="/#leagues">Leagues</a>
            <a href="/#leagues">Tournaments</a>
            <a href="/#community">Community</a>
          </div>

          <a href="/my-all-in" className="profileButton">
            My All In
          </a>
        </div>
      </nav>

      {/* QUICK NAVIGATION */}
<nav className="carmitaQuickNav" aria-label="Explore Play for Carmita">
  <div className="carmitaQuickNavInner">

<a href="/play-for-carmita/why-we-play">
      <span>01</span>
      <strong>WHY WE PLAY</strong>
      <span className="carmitaQuickArrow">↗</span>
    </a>

   <a href="/play-for-carmita/bigger-purpose">
      <span>02</span>
      <strong>BIGGER PURPOSE</strong>
      <span className="carmitaQuickArrow">↗</span>
    </a>

  <a href="/play-for-carmita/event-information">
      <span>03</span>
      <strong>EVENT INFORMATION</strong>
      <span className="carmitaQuickArrow">↗</span>
    </a>

    <a href="/events">
      <span>04</span>
      <strong>EVENTS</strong>
      <span className="carmitaQuickArrow">↗</span>
    </a>

  </div>
</nav>

      {/* HERO */}
      <section className="carmitaHero">

        <div className="carmitaHeroGrid" />
        <div className="carmitaHeroGlow" />

        <div className="carmitaHeroInner">

          <div className="carmitaHeroContent">

            <div className="carmitaSpecialEvent">
              <Heart size={14} />
              ALL IN // PAST EVENT
            </div>

            <p className="carmitaKicker">
              IN HONOR OF OUR MOM
            </p>

            <h1>
              PLAY FOR
              <span>CARMITA.</span>
            </h1>

            <p className="carmitaHeroText">
              A charity soccer tournament, fun run and walk bringing family,
              friends and community together for a purpose bigger than the game.
            </p>

            <p id="register">Registration has closed. Thank you for supporting the Brain Aneurysm Foundation.</p>
            <div className="carmitaHeroMeta">
              <div>
                <CalendarDays size={17} />
                <span>
                  <strong>OCT 31</strong>
                  SATURDAY
                </span>
              </div>

              <div>
                <Clock3 size={17} />
                <span>
                  <strong>9AM–1PM</strong>
                  EVENT TIME
                </span>
              </div>

              <div>
                <Users size={17} />
                <span>
                  <strong>COED 7V7</strong>
                  TOURNAMENT
                </span>
              </div>
            </div>

          </div>


         {/* PLAY FOR CARMITA CAMPAIGN ART */}
<div className="carmitaHeroArtwork">

  <div className="carmitaArtworkGlow" />

  <div className="carmitaArtworkFrame">
    <img
      src="https://raw.githubusercontent.com/frankiep414/all-in-sports/main/public/play_for_carmita_original_photo_preserved%20%281%29.png"
      alt="Play for Carmita charity soccer tournament"
    />

    <div className="carmitaArtworkFade" />
  </div>

</div>

        </div>
      </section>


     
     

      {/* FOOTER */}
      <footer className="carmitaFooter">

        <a href="/" className="carmitaBack">
          <ArrowLeft size={16} />
          ALL IN SPORTS
        </a>

        <p>PLAY FOR CARMITA · 2026</p>

      </footer>

    </main>
  );
}
