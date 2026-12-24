import * as THREE from "three";
import { again, asset } from "./asset";

type Head = {
  codec: string;
  width: number;
  /** of the picture; how near everything is stands in a strip below it, at a quarter of the size */
  height: number;
  /** every so many pictures one that needs no other */
  group: number;
  /** from here on they go round */
  loop: number;
  /** bytes per picture */
  sizes: number[];
};

/** the clock of the decoder only carries the number of the picture */
const TICK = 10_000;
/** a picture this far before the one that is wanted still shows the right thing */
const NEAR = 24;
/** so many decoders may break in a row, and so often may the first picture not come */
const LIVES = 4;
/** what the line will have brought soon is waited for; anything further on is asked for by itself */
const SOON = 1.5e6;
/** milliseconds between two such requests */
const PATIENCE = 400;

/**
 * A film for the scroll bar: pictures rendered in advance in one file, which is fetched from the
 * wanted picture on and decoded in any order. The latest one is in `texture`.
 */
export class Reel {
  texture = fresh();
  /** what was there before a jump, to fade from */
  before = fresh();
  head: Head | null = null;
  /** the picture in `texture`, -1 before the first and right after a cut */
  shown = -1;
  /** the part of the film that is wanted has arrived */
  here = false;
  /** it does not work here */
  failed = false;
  private config: VideoDecoderConfig | null = null;
  private bytes = new Uint8Array(0);
  private starts: number[] = [];
  /** 1 for each picture that is here */
  private have = new Uint8Array(0);
  private url: `/club/${string}` = "/club/";
  /** whether somebody is near enough for it to be fetched */
  private near = true;
  /** the request that is running, and the picture and the byte it has come to */
  private pull: { stop: AbortController; picture: number; at: number } | null = null;
  private pulled = 0;
  /** the line only ever brings the film as a whole, from its beginning */
  private whole = false;
  private decoder: VideoDecoder | null = null;
  private lives = LIVES;
  private played = false;
  private goal = 0;
  private fed = -1;
  private out = -1;
  private patience = 0;
  private line = new AbortController();
  private gone = false;
  private judge: (good: boolean) => void = () => {};

  /** the first of these files that this machine can play; `news` is told when there is something to draw */
  constructor(
    private files: `/club/${string}`[],
    private news: () => void,
  ) {}

  async load() {
    if ("VideoDecoder" in window)
      // first what the machine has a circuit for, then what it can do at all
      for (const how of ["prefer-hardware", "no-preference"] as const)
        for (const url of this.files) {
          if (await this.open(url, how)) return;
          if (this.gone) return;
        }
    this.failed = true;
    this.news();
  }

  /** true with its first picture, false when it cannot be played */
  private async open(url: `/club/${string}`, hardwareAcceleration: HardwareAcceleration) {
    this.line = new AbortController();
    const { signal } = this.line;
    const ask = async (): Promise<Head | null> => {
      if (signal.aborted) return null;
      const answer = await fetch(asset(`${url}.json`), { signal });
      if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
      return answer.json();
    };
    const about = await again(ask, 100).catch(() => null);
    if (!about) return false;
    const { codec, width, height, sizes } = about;
    const config = { codec, codedWidth: width, codedHeight: height * 1.25, optimizeForLatency: true, hardwareAcceleration };
    const { supported } = await VideoDecoder.isConfigSupported(config).catch(() => ({ supported: false }));
    if (!supported || this.gone) return false;
    let at = 0;
    this.starts = sizes.map((n) => (at += n) - n);
    this.starts.push(at);
    this.bytes = new Uint8Array(at);
    this.have = new Uint8Array(sizes.length);
    this.url = `${url}.bin`;
    this.config = config;
    this.head = about;
    const good = new Promise<boolean>((done) => (this.judge = done));
    this.bring();
    this.news();
    if (await good) return true;
    this.halt();
    this.head = this.config = null;
    return false;
  }

  /** fetches as long as somebody is near */
  keep(near: boolean) {
    if (near === this.near) return;
    this.near = near;
    if (near) this.bring();
    else this.halt();
  }

  private halt() {
    this.pull?.stop.abort();
    this.pull = null;
  }

  /** the first picture that is missing from the wanted one's group on, or -1 */
  private ahead() {
    const { group, loop } = this.head!;
    const from = Math.min(this.goal, loop);
    return this.have.indexOf(0, from - (from % group));
  }

  /** brings the film from where it is wanted, until all of it is here */
  private bring(miss = 0) {
    this.halt();
    if (!this.near || this.gone || !this.head) return;
    const { bytes, starts, have } = this;
    const next = this.ahead();
    const picture = next < 0 ? have.indexOf(0) : next;
    if (picture < 0) return;
    const stop = new AbortController();
    const pull = (this.pull = { stop, picture, at: starts[picture] });
    this.pulled = performance.now();
    const run = async () => {
      const answer = await fetch(asset(this.url), { signal: stop.signal, priority: "low", headers: pull.at ? { Range: `bytes=${pull.at}-` } : {} });
      if (!answer.ok) throw new Error(`${this.url}: ${answer.status}`);
      if (pull.at && answer.status !== 206) {
        this.whole = true;
        pull.at = pull.picture = 0;
      }
      const body = answer.body!.getReader();
      for (;;) {
        const { done, value } = await body.read();
        if (done || pull !== this.pull) break;
        bytes.set(value, pull.at);
        pull.at += value.length;
        miss = 0;
        while (pull.picture < have.length && starts[pull.picture + 1] <= pull.at) have[pull.picture++] = 1;
        this.pump();
        // a long stretch that is here already
        const gap = have.indexOf(0, pull.picture);
        if (gap < 0 || (!this.whole && starts[gap] - pull.at > SOON)) break;
      }
      if (pull === this.pull) this.bring();
    };
    run().catch(() => {
      // the line broke: a little later the rest
      if (stop.signal.aborted || miss > 5) return;
      setTimeout(() => pull === this.pull && this.bring(miss + 1), 1000 * 2 ** miss);
    });
  }

  /** somebody has jumped ahead of what the line is bringing, or back to what was left out */
  private hurry() {
    const { pull, starts } = this;
    const next = this.ahead();
    if (!pull || this.whole || next < 0 || performance.now() - this.pulled < PATIENCE) return;
    if (next < pull.picture || starts[next] - pull.at > SOON) this.bring();
  }

  /** the picture to show next; `cut` keeps the one that shows now in `before` */
  want(picture: number, cut = false) {
    this.goal = picture;
    if (cut && this.shown >= 0) {
      [this.texture, this.before] = [this.before, this.texture];
      this.shown = -1;
    }
    this.pump();
  }

  private pump() {
    const { head, goal } = this;
    if (!head || this.gone || this.failed) return;
    // the picture that is wanted, or the last one before it that can be shown: all of its group up to it is here
    let to = goal;
    while (to >= 0 && goal - to <= NEAR) {
      const key = to - (to % head.group);
      const missing = this.have.subarray(key, to + 1).indexOf(0);
      if (missing < 0) break;
      to = key + missing - 1;
      if (missing) break;
    }
    this.here = to >= 0 && goal - to <= NEAR && (goal < head.loop || this.have.indexOf(0, head.loop) < 0);
    this.hurry();
    if (!this.here || to === this.shown) return;
    // on its way
    if (to === this.fed && to !== this.out) return;
    const decoder = (this.decoder ??= this.machine());
    if (decoder.decodeQueueSize) return;
    const key = to - (to % head.group);
    try {
      for (let i = this.fed >= key && this.fed < to ? this.fed + 1 : key; i <= to; i++)
        decoder.decode(
          new EncodedVideoChunk({
            type: i % head.group ? "delta" : "key",
            timestamp: i * TICK,
            data: this.bytes.subarray(this.starts[i], this.starts[i + 1]),
          }),
        );
    } catch (error) {
      return this.lost(error);
    }
    this.fed = to;
    this.wait();
  }

  private machine() {
    const decoder: VideoDecoder = new VideoDecoder({
      output: (picture) => this.show(picture),
      error: (error) => decoder === this.decoder && this.lost(error),
    });
    decoder.addEventListener("dequeue", () => this.pump());
    decoder.configure(this.config!);
    return decoder;
  }

  /** some decoders keep the last picture back until they get another one or are told that there is none */
  private wait() {
    clearTimeout(this.patience);
    const push = () => {
      if (this.decoder?.state !== "configured" || this.out === this.fed) return;
      this.fed = -1;
      // one that takes everything and never answers is as good as none
      if (!this.played && !--this.lives) return this.lost("no picture");
      this.decoder.flush().then(
        () => this.pump(),
        () => {},
      );
    };
    this.patience = window.setTimeout(push, this.out < 0 ? 500 : 60);
  }

  private show(picture: VideoFrame) {
    if (this.gone) return picture.close();
    const n = Math.round(picture.timestamp / TICK);
    this.out = n;
    if (n === this.goal) this.lives = LIVES;
    this.played = true;
    this.judge(true);
    if (this.fed >= 0 && n !== this.fed) this.wait();
    // on the way to the one that is wanted only what brings it nearer, and not past it
    const off = n - this.goal;
    const was = this.shown - this.goal;
    if (off && this.shown >= 0 && (Math.abs(off) >= Math.abs(was) || off * was < 0)) return picture.close();
    const old = this.texture.image as VideoFrame | undefined;
    this.texture.setFrame(picture);
    old?.close?.();
    this.shown = n;
    this.news();
  }

  /** the browser takes decoders back from pages that rest: the next picture gets a new one */
  private lost(error: unknown) {
    console.warn(error);
    if (this.decoder?.state !== "closed") this.decoder?.close();
    this.decoder = null;
    this.fed = this.out = -1;
    if (!this.played) {
      this.lives = LIVES;
      return this.judge(false);
    }
    if (--this.lives <= 0) this.failed = true;
    this.news();
  }

  dispose() {
    this.gone = true;
    this.line.abort();
    this.halt();
    clearTimeout(this.patience);
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    for (const t of [this.texture, this.before]) {
      (t.image as VideoFrame | undefined)?.close?.();
      t.dispose();
    }
  }
}

function fresh() {
  const t = new THREE.VideoFrameTexture();
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false;
  return t;
}
