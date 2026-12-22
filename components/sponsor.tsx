"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { contact, levels, packageFile } from "@/content/site";
import { NOTHING, tryOn } from "./stage/sponsor-store";

export default function Sponsor() {
  const now = useSyncExternalStore(tryOn.subscribe, tryOn.get, () => NOTHING);
  const [note, setNote] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const level = levels.find((l) => l.id === now.level)!;

  const read = (f: File | undefined) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    const image = new Image();
    image.onload = () => {
      tryOn.set({ image });
      setNote("");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setNote("That file is not a picture we can show. Try a PNG, JPG or SVG.");
    };
    image.src = url;
  };

  return (
    <div className="copy sponsor" data-solid>
      <h2>Your logo here</h2>
      <p>Help fund our first FTC season, and your logo rides on the robot.</p>
      <div className="fitting">
        <input
          type="text"
          aria-label="Your company's name"
          placeholder="Your company"
          maxLength={48}
          autoComplete="organization"
          value={now.name}
          onChange={(e) => tryOn.set({ name: e.target.value, image: null })}
        />
        <button type="button" className="button quiet" onClick={() => file.current?.click()}>
          Use a logo
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <p className="fine" role="status">
        {note || "Just a preview. Nothing is uploaded."}
      </p>
      <fieldset>
        <legend className="sr">Sponsorship level</legend>
        {levels.map((l) => (
          <label key={l.id} data-level={l.id}>
            <input type="radio" name="level" className="sr" checked={l.id === now.level} onChange={() => tryOn.set({ level: l.id })} />
            <b>{l.name}</b>
            <span>{l.value}</span>
          </label>
        ))}
      </fieldset>
      <p className="gets" aria-live="polite">
        {level.gets}
      </p>
      <p>Parts, tools, materials and services count the same as cash.</p>
      <p className="go">
        <a className="button quiet" href={`mailto:${contact.email}?subject=${encodeURIComponent(`Sponsoring Cameron Robotics (${level.name})`)}`}>
          Email us
        </a>
        <a className="button" href={packageFile} target="_blank">
          Sponsorship package (PDF)
        </a>
      </p>
      <Address />
    </div>
  );
}

/** the address in plain sight, for people without a mail program */
export function Address() {
  const [done, setDone] = useState(false);
  return (
    <p className="address">
      <a href={`mailto:${contact.email}`}>{contact.email}</a>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(contact.email).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          });
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </p>
  );
}
