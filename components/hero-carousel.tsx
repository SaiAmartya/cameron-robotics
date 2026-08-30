"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { siteContent } from "@/content/site";

const slideCount = siteContent.heroSlides.length;

export default function HeroCarousel() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slideCount);
    }, 6000);

    return () => window.clearInterval(timer);
  }, [isPaused]);

  return (
    <section
      className="hero page-shell"
      role="region"
      aria-labelledby="hero-title"
      aria-roledescription="carousel"
      aria-label="Cameron Robotics in action"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="hero-slides" aria-hidden="true">
        {siteContent.heroSlides.map((slide, index) => (
          <Image
            className={index === activeSlide ? "hero-slide is-active" : "hero-slide"}
            src={slide.src}
            alt=""
            fill
            loading="eager"
            sizes="(max-width: 850px) 100vw, min(1440px, calc(100vw - 64px))"
            style={{ objectPosition: slide.position }}
            key={slide.src}
          />
        ))}
      </div>

      <div className="hero-grid" aria-hidden="true" />
      <div className="hero-corner hero-corner-top" aria-hidden="true" />
      <div className="hero-corner hero-corner-bottom" aria-hidden="true" />

      <div className="hero-copy">
        <h1 id="hero-title">
          Engineer
          <br />
          <span>what’s next.</span>
        </h1>
        <p className="hero-intro">
          Learn to code, wire, design, and build—then take it to the competition floor.
        </p>
        <div className="hero-actions">
          <a className="button button-hero" href="#programs">
            Explore the club <span aria-hidden="true">→</span>
          </a>
          <a className="hero-text-link" href="#mechmania">
            2026 champions <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <div className="hero-controls" aria-label="Choose a carousel image">
        {siteContent.heroSlides.map((slide, index) => (
          <button
            type="button"
            aria-label={`Show carousel image ${index + 1}`}
            aria-pressed={index === activeSlide}
            className={index === activeSlide ? "is-active" : undefined}
            onClick={() => setActiveSlide(index)}
            onFocus={() => setIsPaused(true)}
            onBlur={() => setIsPaused(false)}
            key={slide.src}
          >
            <span>{String(index + 1).padStart(2, "0")}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
