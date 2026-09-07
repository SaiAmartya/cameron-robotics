import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { siteUrl } from "@/content/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Cameron Robotics | Cameron Heights",
  description:
    "A student-led robotics and programming club at Cameron Heights Collegiate Institute in Kitchener, Ontario.",
  openGraph: {
    title: "Cameron Robotics",
    description:
      "Learn to code, wire, design, build, and compete at Cameron Heights.",
    type: "website",
    images: [
      {
        url: "/images/cameron-team.webp",
        width: 2200,
        height: 1650,
        alt: "Cameron Robotics members at MechMania 2026",
      },
    ],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
