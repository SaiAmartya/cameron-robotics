import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { site, siteUrl } from "@/content/site";
import "./globals.css";

const jersey = localFont({ src: "./fonts/cameron-jersey.woff2", variable: "--font-jersey", display: "block" });
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-barlow" });
const condensed = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-condensed" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: site.title,
  description: site.description,
  openGraph: {
    title: "Cameron Robotics",
    description: site.description,
    type: "website",
    images: [{ url: "/images/og.jpg", width: 1200, height: 630, alt: "Cameron Robotics' FTC robot under the club's name in gold blocks" }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0a35d8" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      data-stage="off"
      suppressHydrationWarning
      className={`${jersey.variable} ${barlow.variable} ${condensed.variable}`}
    >
      <body>
        {/* without scripts the page stays a plain one; with them it waits for the 3D scenes */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.stage='loading'" }} />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
