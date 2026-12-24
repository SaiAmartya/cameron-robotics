const [models, club, films] = process.env.ASSETS!.split(" ");
const NUMBERS: Record<string, string> = { "3d": models, club, films };

/** the address of a large file in `public`, with a number that changes with its contents: browsers may keep it for good */
export const asset = (path: `/${"3d" | "club" | "films"}/${string}`) => `${path}?v=${NUMBERS[path.split("/")[1]]}`;

/** a request that got lost is made again, each time a little later */
export async function again<T>(job: () => Promise<T>, tries = 3): Promise<T> {
  for (let wait = 500; tries > 1; tries--, wait = Math.min(wait * 3, 8000)) {
    try {
      return await job();
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  return job();
}
