export const siteContent = {
  navigation: [
    { label: "Programs", href: "#programs" },
    { label: "MechMania", href: "#mechmania" },
    { label: "FTC", href: "#ftc" },
  ],
  heroSlides: [
    {
      src: "/images/cameron-team.webp",
      position: "center center",
    },
    {
      src: "/images/mechmania-focus.webp",
      position: "center center",
    },
    {
      src: "/images/workshop-build.webp",
      position: "center center",
    },
    {
      src: "/images/field-demo.webp",
      position: "center center",
    },
  ],
  programs: [
    {
      number: "01",
      title: "Code",
      summary:
        "Start with Python fundamentals or push into algorithms, machine learning, web scraping, and competition problems.",
      detail: "BEGINNER + ADVANCED",
    },
    {
      number: "02",
      title: "Build",
      summary:
        "Wire circuits, program Arduino boards, control motors and servos, and turn a sketch into a working machine.",
      detail: "ELECTRONICS + CONTROL",
    },
    {
      number: "03",
      title: "Design",
      summary:
        "Model parts in CAD, fabricate, assemble, test, and learn why the best design is usually the next iteration.",
      detail: "CAD + MECHANICAL",
    },
    {
      number: "04",
      title: "Compete",
      summary:
        "Bring the disciplines together through robotics competitions, computing contests, and hackathons.",
      detail: "TEAMWORK + STRATEGY",
    },
  ],
  proofPoints: [
    { value: "2026", label: "MechMania champions" },
    { value: "02", label: "learning tracks in 2025–26" },
    { value: "01", label: "rookie FTC season" },
  ],
  challenges: [
    {
      title: "Sharpshooter",
      summary: "Collect rings, retain them, and score into bins at different heights.",
    },
    {
      title: "Tree Planting",
      summary: "Collect model saplings and place as many as possible in a designated lane.",
    },
  ],
} as const;

export const externalLinks = {
  school: "https://chc.wrdsb.ca/",
  mechmania: "https://www.mechmania.ca/",
  first: "https://www.firstinspires.org/programs/ftc/",
  firstPhotos: "https://www.firstinspires.org/about/press-room/first-photos",
} as const;

const vercelProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (vercelProductionUrl ? `https://${vercelProductionUrl}` : "http://localhost:3000");
