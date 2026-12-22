export const site = {
  title: "Cameron Robotics | FTC 37081, Cameron Heights",
  description:
    "The student-led robotics club at Cameron Heights Collegiate Institute in Kitchener, Ontario. FIRST Tech Challenge team 37081.",
} as const;

export const navigation = [
  { label: "Award", href: "#award" },
  { label: "Club", href: "#club" },
  { label: "Drive", href: "#match" },
  { label: "Robot", href: "#robot" },
  { label: "Films", href: "#films" },
] as const;

/** What Robot Two can do; the robot shows them one after the other. */
export const features = [
  { title: "FLOWER ramp", summary: "Swings down to unload a FLOWER." },
  { title: "Auto-aiming turret", summary: "Stays locked on the goal." },
  { title: "Field-centric driving", summary: "Goes where the driver points." },
  { title: "Adjustable hood", summary: "Sets the arc for every distance." },
  { title: "Four-shot burst", summary: "Fires four POLLEN back to back." },
] as const;

/** Name plates shown while the robot is apart. `at` is a place on the assembled robot in CAD metres. */
export const plates = [
  { name: "Flywheel", at: [0, -0.068, 0.29] },
  { name: "Limelight 3A", at: [0, 0.062, 0.216] },
  { name: "Turret", at: [0, -0.068, 0.2] },
  { name: "Intake", at: [0, 0.135, 0.093] },
  { name: "Battery", at: [0, -0.203, 0.093] },
  { name: "Mecanum wheels", at: [0.13, 0.0525, 0.0536] },
] as const;

/** The four steps of the robot in the club scene, each with the stretch of its film that suits the line's colour. */
export const disciplines = [
  { title: "Design", summary: "Paper sketches, then CAD in Onshape and Fusion.", from: -1, to: 0.228 },
  { title: "Wire", summary: "Motors, servos and sensors. Beginners start on Arduino.", from: 0.285, to: 0.485 },
  { title: "Build", summary: "3D printers and a three-\u2060axis CNC mill.", from: 0.505, to: 0.72 },
  { title: "Code", summary: "Python lessons for new members, Java on the robot.", from: 0.757, to: 2 },
] as const;

export const films: { id: string; title: string; note?: string }[] = [
  {
    id: "lights-camera-action",
    title: "Lights, camera, action",
    note: "SpaceX, Palantir and Lockheed Martin are placeholders, not our actual sponsors.",
  },
  { id: "colosseum", title: "Colosseum" },
];

/** From our sponsorship package; levels go by total value. */
export const levels = [
  {
    id: "bronze",
    name: "Bronze",
    value: "Up to $499",
    gets: "A small logo on the robot and our hoodies, two Instagram posts, and a logo and link on this site.",
  },
  {
    id: "silver",
    name: "Silver",
    value: "$500 to $999",
    gets: "A medium logo on the robot and our hoodies, three Instagram posts and a larger logo on this site.",
  },
  {
    id: "gold",
    name: "Gold",
    value: "$1,000 and up",
    gets: "Large logos on the front, sides and back of the robot, on our hoodies and at the top of this site, and five Instagram posts.",
  },
] as const;

export const packageFile = "/cameron-robotics-sponsorship.pdf";

export const contact = {
  email: "cameronheightsrobotics@gmail.com",
  instagram: "https://www.instagram.com/cameron_robotics/",
} as const;

export const links = {
  school: "https://chc.wrdsb.ca/",
  mechmania: "https://www.mechmania.ca/",
  first: "https://www.firstinspires.org/programs/ftc/",
  team: "https://ftc-events.firstinspires.org/2026/team/37081",
} as const;

const vercelProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (vercelProductionUrl ? `https://${vercelProductionUrl}` : "http://localhost:3000");
