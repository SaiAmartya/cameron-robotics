import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

/** a number that changes with what is in a folder of `public` */
const contents = (folder: string) => {
  const hash = createHash("sha256");
  for (const name of readdirSync(`public/${folder}`).sort()) hash.update(name).update(readFileSync(`public/${folder}/${name}`));
  return hash.digest("hex").slice(0, 8);
};

const config: NextConfig = {
  images: { formats: ["image/avif", "image/webp"] },
  env: { ASSETS: ["3d", "club", "films"].map(contents).join(" ") },
  // whatever is asked for with its number (components/stage/asset.ts) never changes, so a browser asks only once
  // (the numbers are made when a server starts, so not while they are being worked on)
  headers: async () =>
    process.env.NODE_ENV === "production"
      ? [
          {
            source: "/:folder(3d|club|films)/:file",
            has: [{ type: "query", key: "v" }],
            headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
          },
        ]
      : [],
};

export default config;
