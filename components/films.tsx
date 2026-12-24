"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { films } from "@/content/site";
import { asset } from "./stage/asset";

export default function Films() {
  const [open, setOpen] = useState<number | null>(null);
  const box = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const show = (e: Event) => flushSync(() => setOpen((e as CustomEvent<number>).detail));
    addEventListener("film", show);
    return () => removeEventListener("film", show);
  }, []);

  useEffect(() => {
    const d = box.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
    if (open === null && d.open) d.close();
    // with sound, a browser plays it only if this still belongs to the visitor's click; if not, they press play
    if (open !== null) d.querySelector("video")?.play().catch(() => {});
  }, [open]);

  const film = open === null ? null : films[open];
  const next = () => setOpen((i) => (i === null ? i : (i + 1) % films.length));

  return (
    <>
      <div className="copy">
        <h2>Two short films</h2>
        <p>Rendered from our own CAD.</p>
      </div>
      <ul className="tickets">
        {films.map((f, i) => (
          <li key={f.id} data-film>
            {/* only the page without 3D shows this picture */}
            <Image src={`/films/${f.id}.webp`} alt="" width={720} height={1280} sizes="360px" />
            <a
              className="button"
              href={`/films/${f.id}.mp4`}
              aria-label={`Play the film “${f.title}”`}
              onClick={(e) => {
                e.preventDefault();
                setOpen(i);
              }}
            >
              {f.title}
            </a>
            {f.note && <p className="fine">{f.note}</p>}
          </li>
        ))}
      </ul>
      <dialog
        ref={box}
        className="player"
        data-solid
        aria-label={film ? `Film: ${film.title}` : "Film"}
        onClose={() => setOpen(null)}
        onClick={(e) => e.target === e.currentTarget && setOpen(null)}
      >
        {film && (
          <>
            <video key={film.id} src={asset(`/films/${film.id}.mp4`)} poster={asset(`/films/${film.id}.webp`)} controls playsInline loop />
            <div className="player-bar">
              <h3>{film.title}</h3>
              <button type="button" className="button quiet" onClick={next}>
                Next
              </button>
              <button type="button" className="button" onClick={() => setOpen(null)}>
                Close
              </button>
              {film.note && <p className="fine">{film.note}</p>}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
