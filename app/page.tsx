import Image from "next/image";
import Drive from "@/components/drive";
import Films from "@/components/films";
import Sponsor, { Address } from "@/components/sponsor";
import Stage from "@/components/stage/stage";
import { contact, disciplines, features, links, navigation, plates } from "@/content/site";

function World({
  id,
  name,
  len,
  under,
  children,
}: {
  id: string;
  name: string;
  /** how long this world lasts, in screens */
  len: number;
  /** it lies still while the page in front of it slides away */
  under?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className={`world world-${name}`}
      data-world={name}
      data-under={under || undefined}
      style={{ "--len": len } as React.CSSProperties}
    >
      <div className="pin" data-state={name === "title" ? "open" : "shut"}>
        {children}
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <header className="bar">
        <a className="mark" href="#top" aria-label="Cameron Robotics, back to the top">
          <Image src="/logo.svg" alt="" width={30} height={36} unoptimized />
          <span>
            Cameron
            <br />
            Robotics
          </span>
        </a>
        <nav aria-label="Main">
          {navigation.map((item) => (
            <a href={item.href} key={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <a className="ask" href="#sponsor">
          Sponsor us
        </a>
        <a className="plate" href={links.team} target="_blank" rel="noreferrer" aria-label="FTC team 37081 on the FIRST events site">
          37081
        </a>
      </header>

      <Stage />

      <main id="top">
        <World id="start" name="title" len={0.7}>
          <h1 className="sr">Cameron Robotics</h1>
          <div className="copy">
            <p>The robotics club at Cameron Heights Collegiate in Kitchener, and home of FTC team 37081.</p>
            <p className="go">
              <a className="button" href="#join">
                Join the club
              </a>
              <a className="button quiet" href="#match">
                Drive the robot
              </a>
            </p>
          </div>
          <p className="aside">Click a letter</p>
        </World>

        <World id="award" name="award" len={2}>
          <div className="copy show" data-from="-1" data-to="0.46">
            <h2>Innovate Award</h2>
            <p>Waterloo Qualifier, December 6, 2026. Our first FTC competition.</p>
          </div>
          <div className="copy show" data-from="0.56">
            <h2>It was for the swerve</h2>
            <p>We designed, machined and programmed our own drivetrain.</p>
            <div className="proof">
              <Image src="/images/swerve-plate-mill.webp" alt="One of our aluminum swerve plates being cut on a CNC mill" width={1600} height={899} sizes="320px" />
              <Image src="/images/swerve-underside.webp" alt="The underside of our first FTC robot, with its four swerve modules" width={900} height={760} sizes="220px" />
            </div>
          </div>
        </World>

        <World id="club" name="club" len={2.6}>
          <div className="copy">
            <h2 className="sr">What we do</h2>
            <ol className="steps">
              {disciplines.map((d, i) => (
                <li key={d.title} data-from={i === 0 ? -1 : i / 4} data-to={i === 3 ? 2 : (i + 1) / 4}>
                  <h3>{d.title}</h3>
                  <p>{d.summary}</p>
                </li>
              ))}
            </ol>
          </div>
          <p className="aside">About 20 students, Grades 9 to 12</p>
        </World>

        <World id="aim" name="aim" len={2}>
          <div className="copy show" data-from="-1">
            <h2>Rookie season</h2>
            <p>Our first year in FIRST Tech Challenge. The game is BIOBUZZ.</p>
          </div>
        </World>

        <World id="match" name="match" len={1.2}>
          <Drive />
        </World>

        <World id="robot" name="parts" len={5}>
          <div className="copy show" data-from="-1" data-to="0.45">
            <h2>Robot two</h2>
            <ul className="features">
              {features.map((f, i) => (
                <li key={f.title} data-from={i === 0 ? -1 : i * 0.084} data-to={i === 4 ? 1 : (i + 1) * 0.084}>
                  <h3>{f.title}</h3>
                  <p>{f.summary}</p>
                </li>
              ))}
            </ul>
          </div>
          <svg className="leaders" aria-hidden="true">
            {plates.map((c) => (
              <line key={c.name} />
            ))}
            {plates.map((c) => (
              <circle key={c.name} r="5" />
            ))}
          </svg>
          <ul className="notes">
            {plates.map((c) => (
              <li key={c.name} data-note>
                {c.name}
              </li>
            ))}
          </ul>
          <div className="copy right show" data-from="0.94">
            <h2>Next up</h2>
            <p>Central Toronto Qualifier, February 6, 2027.</p>
          </div>
        </World>

        <World id="films" name="films" len={1.6}>
          <Films />
        </World>

        <div className="paper" data-cover>
          <section className="sheet" id="mechmania">
            <h2>
              MechMania
              <br />
              champions
            </h2>
            <div className="sheet-lead">
              <p>
                Two challenges, two robots, one regional championship. After weeks of CAD, circuits, fabrication and debugging, we won
                MechMania 2026 at the University of Waterloo.
              </p>
              <dl>
                <div>
                  <dt>Sharpshooter</dt>
                  <dd>Collect rings and score them into bins at different heights.</dd>
                </div>
                <div>
                  <dt>Tree Planting</dt>
                  <dd>Pick up model saplings and plant as many as possible in a lane.</dd>
                </div>
              </dl>
              <a className="link" href={links.mechmania} target="_blank" rel="noreferrer">
                About MechMania
              </a>
            </div>
            <div className="wall">
              <figure>
                <Image src="/images/cameron-team.webp" alt="Cameron Robotics members together after MechMania 2026" fill sizes="100vw" />
              </figure>
              <figure>
                <Image src="/images/competition-robots.webp" alt="Our two MechMania robots and a controller on a workbench" fill sizes="(max-width: 820px) 50vw, 34vw" />
              </figure>
              <figure>
                <Image src="/images/field-demo.webp" alt="Members crowded around the field while one of our robots drives" fill sizes="(max-width: 820px) 100vw, 66vw" />
              </figure>
              <figure>
                <Image src="/images/mechmania-focus.webp" alt="A member driving with a controller while the others watch" fill sizes="(max-width: 820px) 100vw, 66vw" />
              </figure>
              <figure>
                <Image src="/images/competition-team.webp" alt="Members adjusting their robot between matches" fill sizes="(max-width: 820px) 50vw, 34vw" />
              </figure>
            </div>
          </section>

          <section className="sheet first">
            <figure>
              <Image src="/images/workshop-build.webp" alt="Two members working on a small wheeled robot" fill sizes="(max-width: 820px) 100vw, 60vw" />
            </figure>
            <div>
              <h2>Never built anything?</h2>
              <p>Come anyway. Beginners and experienced members build side by side.</p>
            </div>
          </section>
          <div className="teeth" aria-hidden="true" />
        </div>

        <World id="sponsor" name="sponsor" len={1.9} under>
          <Sponsor />
        </World>

        <World id="join" name="join" len={0.4}>
          <h2 className="sr">Build with us</h2>
          <div className="copy">
            <p>New members and mentors are welcome all year. Ask at the school, or write to us.</p>
            <Address />
            <p className="go">
              <a className="button" href={links.school} target="_blank" rel="noreferrer">
                Cameron Heights
              </a>
              <a className="button quiet" href={contact.instagram} target="_blank" rel="noreferrer">
                Instagram
              </a>
            </p>
          </div>
          <footer>
            <p>Student-led at Cameron Heights Collegiate Institute, Kitchener, Ontario</p>
            <p>
              <a href={links.team} target="_blank" rel="noreferrer">
                FTC 37081
              </a>{" "}
              <a href={links.first} target="_blank" rel="noreferrer">
                FIRST Tech Challenge
              </a>
            </p>
          </footer>
        </World>
      </main>
    </>
  );
}
