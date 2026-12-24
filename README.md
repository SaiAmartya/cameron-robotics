# Cameron Robotics

The public website for Cameron Robotics, a student-led robotics and programming club at Cameron Heights Collegiate Institute in Kitchener, Ontario.

## Local development

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Content

Public facts, programs, navigation, and external links are kept in `content/site.ts`. Update that file when club details are confirmed. Photos live in `public/images` and should only be replaced with media approved for public use.

## The 3D scenes

One WebGL canvas (three.js) lies behind the whole page. Every `<section data-world="...">` in `app/page.tsx` owns a
stretch of the scroll bar and has a scene of its own in `components/stage/worlds`; `components/stage/engine.ts` draws
them and opens each one through a hexagon in the one before.

- `public/3d` holds the models, made from the CAD of our second robot, our swerve module and FIRST's field. A model comes
  in steps, each finer than the one before (`robot-1` to `robot-3`); `pack.ts` fetches and draws the coarsest whose
  difference would not show at the size on the screen. `models.json` says what is where in the files.
- The page opens with the lettering, then the robot. After that only what is near on the scroll bar is fetched; the code
  of all scenes but the first is in `worlds/later.ts`.
- Files in `public/3d`, `public/club` and `public/films` are asked for with a number made from their contents
  (`asset.ts`, `next.config.ts`), so browsers keep them until they change.
- Two seconds after the last touch a scene comes to rest: `develop.ts` adds up 96 slightly different pictures of it, with
  softer light (`sky.ts`) and a robot of six times as many triangles (`fine.ts`, `robot-fine`), and then stops drawing.
- Reflections are filtered once for all scenes, which mix their own light from it (`studioLight` in `look.ts`). This reaches into
  three's `PMREMGenerator`: look at it again when three is updated.
- `components/stage/sim` is the driving simulator: the match, its physics and the robot's numbers, with tests.
- `components/stage/stickers.json` says where sponsors' logos go on the robot.
- `public/club` holds the film of design, wire, build and code. It was rendered in Blender, every picture of it, and the
  scroll bar winds it: `reel.ts` decodes the picture that is asked for (HEVC, or AV1 where that is missing),
  `worlds/club.ts` draws it. A strip below each
  picture says how near everything in it is, which gives the film depth under the pointer. The last 4 seconds go round.
- `public/films` holds the two short films and their still pictures. Their titles, and the note that the sponsors in the
  first one are placeholders, are in `content/site.ts`.
- Without WebGL or scripts the page falls back to plain coloured sections (`data-stage="off"` in `app/globals.css`).
- With "reduce motion" on, the scenes cut instead of opening and nothing moves by itself.

## Sponsorship package

`sponsorship/package.html` is the source of `public/cameron-robotics-sponsorship.pdf`; how to make the PDF is written at
its top. The levels are also in `content/site.ts`: change both.

## Photo credits

FTC competition photography is provided by [FIRST](https://www.firstinspires.org/about/press-room/first-photos) for promotion of FIRST programs:

- [Championship field](https://www.firstinspires.org/hubfs/image-library/ftc-260502jef2259.jpg)
- [Pit build](https://www.firstinspires.org/hubfs/image-library/ftc-260430ben00770.jpg)

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Analytics

Vercel Web Analytics counts the visits (`<Analytics />` in `app/layout.tsx`); the numbers are in the project's Analytics
tab on Vercel.

## Deployment

The site is a standard Next.js application and can be imported directly into Vercel.
Vercel's production URL is detected automatically. Set `NEXT_PUBLIC_SITE_URL` to the
final custom domain if one is added later.
