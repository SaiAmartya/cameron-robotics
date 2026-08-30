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

## Photo credits

FTC competition photography is provided by [FIRST](https://www.firstinspires.org/about/press-room/first-photos) for promotion of FIRST programs:

- [Championship field](https://www.firstinspires.org/hubfs/image-library/ftc-260502jef2259.jpg)
- [Pit build](https://www.firstinspires.org/hubfs/image-library/ftc-260430ben00770.jpg)

## Checks

```bash
npm run lint
npm run typecheck
npm run build
```

## Deployment

The site is a standard Next.js application and can be imported directly into Vercel.
Vercel's production URL is detected automatically. Set `NEXT_PUBLIC_SITE_URL` to the
final custom domain if one is added later.
