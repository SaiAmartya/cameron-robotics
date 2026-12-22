import * as THREE from "three";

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

/**
 * A film for the scroll bar: pictures rendered in advance, fetched as one file and decoded
 * when they are asked for, in any order. The latest one is in `texture`.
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
  private got = 0;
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
    private files: string[],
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
  private async open(url: string, hardwareAcceleration: HardwareAcceleration) {
    this.line = new AbortController();
    const { signal } = this.line;
    const about: Head | null = await fetch(`${url}.json`, { signal })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!about) return false;
    const { codec, width, height, sizes } = about;
    const config = { codec, codedWidth: width, codedHeight: height * 1.25, optimizeForLatency: true, hardwareAcceleration };
    const { supported } = await VideoDecoder.isConfigSupported(config).catch(() => ({ supported: false }));
    if (!supported || this.gone) return false;
    let at = 0;
    this.starts = sizes.map((n) => (at += n) - n);
    this.starts.push(at);
    this.bytes = new Uint8Array(at);
    this.got = 0;
    this.config = config;
    this.head = about;
    const good = new Promise<boolean>((done) => (this.judge = done));
    void this.pull(`${url}.bin`, this.bytes, signal);
    this.news();
    if (await good) return true;
    this.line.abort();
    this.head = this.config = null;
    return false;
  }

  /** the pictures; when the line breaks, the rest of them a little later */
  private async pull(url: string, bytes: Uint8Array, signal: AbortSignal) {
    for (let miss = 0; miss < 6 && this.got < bytes.length; miss++) {
      if (miss) await new Promise((done) => setTimeout(done, 1000 * 2 ** miss));
      try {
        const answer = await fetch(url, { signal, headers: this.got ? { Range: `bytes=${this.got}-` } : {} });
        if (!answer.ok) continue;
        let at = answer.status === 206 ? this.got : 0;
        const body = answer.body!.getReader();
        for (;;) {
          const { done, value } = await body.read();
          if (done) break;
          bytes.set(value, at);
          at += value.length;
          if (at <= this.got) continue;
          this.got = at;
          this.pump();
        }
      } catch {
        if (signal.aborted) return;
      }
    }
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
    // the picture that is wanted, or the last one before it that is here
    let to = goal;
    while (to >= 0 && this.starts[to + 1] > this.got) to--;
    this.here = to >= 0 && goal - to <= NEAR && (goal < head.loop || this.got === this.bytes.length);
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
