import Image from "next/image";
import HeroCarousel from "@/components/hero-carousel";
import { externalLinks, siteContent } from "@/content/site";

function Arrow({ direction = "up" }: { direction?: "up" | "right" }) {
  return <span aria-hidden="true">{direction === "up" ? "↗" : "→"}</span>;
}

function Wordmark() {
  return (
    <a className="wordmark" href="#top" aria-label="Cameron Robotics home">
      <span className="wordmark-mark" aria-hidden="true">
        <Image src="/images/cameron-robotics-mark.png" alt="" width={52} height={52} />
      </span>
      <span>
        Cameron
        <br />
        Robotics
      </span>
    </a>
  );
}

export default function Home() {
  return (
    <main id="top">
      <header className="site-header page-shell">
        <Wordmark />
        <nav aria-label="Primary navigation">
          {siteContent.navigation.map((item) => (
            <a href={item.href} key={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <a className="header-link" href="#connect">
          Join the build <Arrow direction="right" />
        </a>
      </header>

      <HeroCarousel />

      <section className="proof-strip" aria-label="Club highlights">
        <div className="page-shell proof-grid">
          {siteContent.proofPoints.map((point) => (
            <div className="proof-point" key={point.label}>
              <strong>{point.value}</strong>
              <span>{point.label}</span>
            </div>
          ))}
          <div className="proof-signal" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
      </section>

      <section className="programs section-shell" id="programs" aria-labelledby="programs-title">
        <div className="section-heading">
          <h2 id="programs-title">
            Start curious.
            <br />
            Leave capable.
          </h2>
        </div>

        <div className="program-grid">
          {siteContent.programs.map((program) => (
            <article className="program-card" key={program.title}>
              <div className="program-card-top">
                <span>{program.number}</span>
                <span className="program-icon" aria-hidden="true">
                  +
                </span>
              </div>
              <h3>{program.title}</h3>
              <p>{program.summary}</p>
              <span className="program-detail">{program.detail}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="photo-break" aria-label="Students building a robot together">
        <Image
          src="/images/workshop-build.webp"
          alt="Two students collaborating on a small wheeled robot"
          fill
          sizes="100vw"
        />
        <p>
          Lesson <span>→</span> project <span>→</span> team <span>→</span> competition
        </p>
      </section>

      <section className="mechmania section-shell" id="mechmania" aria-labelledby="mechmania-title">
        <div className="mechmania-heading">
          <div>
            <p className="section-kicker">Proof, not promises</p>
            <h2 id="mechmania-title">
              Cameron wins
              <br />
              MechMania 2026.
            </h2>
          </div>
          <p>
            Two robot challenges. Weeks of CAD, circuits, fabrication, debugging, and
            driving. One regional championship at the University of Waterloo.
          </p>
        </div>

        <div className="victory-layout">
          <figure className="victory-photo">
            <Image
              src="/images/cameron-team.webp"
              alt="Cameron Robotics members posing together after MechMania 2026"
              fill
              sizes="(max-width: 850px) 100vw, 68vw"
            />
            <figcaption>CAMERON ROBOTICS · MECHMANIA 2026</figcaption>
          </figure>
          <aside className="victory-badge" aria-label="MechMania champions">
            <span>MM</span>
            <strong>1st</strong>
            <p>2026<br />CHAMPIONS</p>
          </aside>
        </div>

        <div className="challenge-grid">
          {siteContent.challenges.map((challenge, index) => (
            <article key={challenge.title}>
              <span>CHALLENGE 0{index + 1}</span>
              <h3>{challenge.title}</h3>
              <p>{challenge.summary}</p>
            </article>
          ))}
          <a
            className="challenge-link"
            href={externalLinks.mechmania}
            target="_blank"
            rel="noreferrer"
          >
            Explore MechMania <Arrow />
          </a>
        </div>

        <div className="mechmania-gallery" aria-label="Cameron Robotics at MechMania 2026">
          <figure>
            <Image
              src="/images/competition-robots.webp"
              alt="Cameron's MechMania robots and controls on a workbench"
              fill
              sizes="(max-width: 700px) 100vw, 56vw"
            />
          </figure>
          <figure>
            <Image
              src="/images/competition-team.webp"
              alt="Cameron students making adjustments to their MechMania robot"
              fill
              sizes="(max-width: 700px) 100vw, 42vw"
            />
          </figure>
        </div>
      </section>

      <section className="ftc" id="ftc" aria-labelledby="ftc-title">
        <div className="section-shell ftc-inner">
          <div className="ftc-heading">
            <h2 id="ftc-title">
              FIRST Tech
              <br />
              Challenge.
            </h2>
            <div className="ftc-brief">
              <p>
                In 2026–27, Cameron begins its first FTC season: one competition robot,
                every discipline working together.
              </p>
              <a
                className="button button-light"
                href={externalLinks.first}
                target="_blank"
                rel="noreferrer"
              >
                Explore FTC <Arrow />
              </a>
            </div>
          </div>

          <div className="ftc-visual">
            <figure className="ftc-photo ftc-photo-main">
              <Image
                src="/images/ftc-competition.webp"
                alt="FIRST Tech Challenge teams and robots competing on the championship field"
                fill
                sizes="(max-width: 850px) 100vw, 64vw"
              />
            </figure>
            <div className="ftc-signature">
              <span aria-hidden="true">FTC</span>
              <a
                href={externalLinks.firstPhotos}
                target="_blank"
                rel="noreferrer"
              >
                Official FIRST photos <Arrow />
              </a>
            </div>
            <figure className="ftc-photo ftc-photo-detail">
              <Image
                src="/images/ftc-pit-build.webp"
                alt="FIRST Tech Challenge students making adjustments to their robot in the pits"
                fill
                sizes="(max-width: 600px) 100vw, 32vw"
              />
            </figure>
          </div>
        </div>
      </section>

      <section className="workshop section-shell" aria-labelledby="workshop-title">
        <div className="workshop-image">
          <Image
            src="/images/robotics-workshop.webp"
            alt="Cameron Robotics students working with tools and electronics in the school workshop"
            fill
            sizes="(max-width: 850px) 100vw, 58vw"
          />
        </div>
        <div className="workshop-copy">
          <h2 id="workshop-title">Your first build belongs here.</h2>
          <p>
            Cameron Robotics brings beginners and experienced students into the same room.
            Members learn by doing, then return ready to help the next person start.
          </p>
        </div>
      </section>

      <section className="connect" id="connect" aria-labelledby="connect-title">
        <div className="section-shell connect-inner">
          <p className="section-kicker">Students · mentors · partners</p>
          <h2 id="connect-title">Come build the next season.</h2>
          <p>
            Want to join, mentor, donate equipment, or support the team? Connect with
            Cameron Heights and ask about Cameron Robotics.
          </p>
          <a
            className="button button-dark"
            href={externalLinks.school}
            target="_blank"
            rel="noreferrer"
          >
            Visit Cameron Heights <Arrow />
          </a>
        </div>
      </section>

      <footer className="site-footer page-shell">
        <Wordmark />
        <p>
          A student-led club at Cameron Heights Collegiate Institute
          <br />
          Kitchener, Ontario
        </p>
        <div className="footer-links">
          <a href="#top">Back to top ↑</a>
          <a href={externalLinks.school} target="_blank" rel="noreferrer">
            Cameron Heights ↗
          </a>
        </div>
      </footer>
    </main>
  );
}
