"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { contact, levels, packageFile, places } from "@/content/site";
import { NOTHING, tryOn } from "./stage/sponsor-store";

export default function Sponsor() {
  const now = useSyncExternalStore(tryOn.subscribe, tryOn.get, () => NOTHING);
  const [note, setNote] = useState("");
  const file = useRef<HTMLInputElement>(null);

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

  const chosen = (id: string) => (id === now.level ? "" : undefined);

  return (
    <>
      <div className="copy sponsor" data-solid>
        <h2>Become a Sponsor</h2>
        <p>Help fund our first FTC season. Parts, tools and services count the same as cash.</p>
        <table>
          <caption className="sr">What each sponsorship level gets</caption>
          <thead>
            <tr>
              <td />
              {levels.map((l) => (
                <th key={l.id} scope="col" data-level={l.id} data-on={chosen(l.id)}>
                  <label>
                    <input type="radio" name="level" className="sr" checked={l.id === now.level} onChange={() => tryOn.set({ level: l.id })} />
                    <b>{l.name}</b>
                    <span>{l.value}</span>
                  </label>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {places.map((place, i) => (
              <tr key={place}>
                <th scope="row">{place}</th>
                {levels.map((l) => (
                  <td key={l.id} data-on={chosen(l.id)} onClick={() => tryOn.set({ level: l.id })}>
                    {l.gets[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="go">
          <a className="button quiet" href={`mailto:${contact.email}?subject=${encodeURIComponent("Sponsoring Cameron Robotics")}`}>
            Email us
          </a>
          <a className="button" href={packageFile} target="_blank">
            Sponsorship package (PDF)
          </a>
        </p>
      </div>
      <div className="fitting" data-solid>
        <label htmlFor="company">See your logo on the robot</label>
        <div>
          <input
            id="company"
            type="text"
            placeholder="Try your company name"
            maxLength={48}
            autoComplete="organization"
            value={now.name}
            onChange={(e) => {
              tryOn.set({ name: e.target.value, image: null });
              setNote("");
            }}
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
        <p className="fine" role="status" data-wrong={note ? "" : undefined}>
          {note || "Just a preview. Nothing is uploaded."}
        </p>
      </div>
    </>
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
