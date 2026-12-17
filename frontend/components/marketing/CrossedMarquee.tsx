"use client";

import { useEffect, useRef } from "react";

const workflows = [
  "Voice Interview",
  "Evidence-Led Edits",
  "Resume Review",
  "Application Writing",
  "Role Match",
  "Actionable Feedback",
];

const roles = [
  "DevOps Engineer",
  "Product Manager",
  "Frontend Developer",
  "Backend Developer",
  "Full-Stack Engineer",
  "Software Engineer",
  "Data Analyst",
  "QA Engineer",
  "AI / ML Engineer",
];

const itemsByTrack = [workflows, roles] as const;

export function CrossedMarquee() {
  const rootRef = useRef<HTMLDivElement>(null);
  const firstTrackRef = useRef<HTMLDivElement>(null);
  const secondTrackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const tracks = [firstTrackRef.current, secondTrackRef.current];
    if (!root || tracks.some((track) => !track)) return;

    const motionOff = window.matchMedia("(prefers-reduced-motion: reduce)");
    const state = tracks.map((track) => ({ position: 0, setWidth: 0, direction: 1, track })) as {
      position: number;
      setWidth: number;
      direction: number;
      track: HTMLDivElement | null;
    }[];
    state[1].direction = -1;
    const physicsByKey = new Map<string, {
      hangers: HTMLElement[];
      angle: number;
      velocity: number;
      phase: number;
      amplitude: number;
      direction: number;
      trackIndex: number;
    }>();
    let physics = Array.from(physicsByKey.values());

    const refreshHangers = () => {
      tracks.forEach((track, trackIndex) => {
        if (!track) return;
        itemsByTrack[trackIndex].forEach((_, itemIndex) => {
          const key = `${trackIndex}:${itemIndex}`;
          let swing = physicsByKey.get(key);
          if (!swing) {
            swing = {
              hangers: [],
              angle: 0,
              velocity: 0,
              phase: itemIndex * 0.91 + (trackIndex === 1 ? 1.2 : 0),
              amplitude: 7 + (itemIndex % 3) * 2,
              direction: trackIndex === 1 ? -1 : 1,
              trackIndex,
            };
            physicsByKey.set(key, swing);
          }
          swing.hangers = Array.from(track.querySelectorAll<HTMLElement>(
            `[data-track-index="${trackIndex}"][data-sway-index="${itemIndex}"]`,
          ));
        });
      });
      physics = Array.from(physicsByKey.values());
    };

    const ensureCoverage = () => {
      state.forEach(({ track }, trackIndex) => {
        if (!track) return;
        const template = track.querySelector<HTMLElement>(".story-marquee__set");
        if (!template) return;
        const setWidth = template.offsetWidth;
        if (!setWidth) return;
        const requiredWidth = root.getBoundingClientRect().width * 2.5;
        while (track.scrollWidth < requiredWidth) {
          const copy = template.cloneNode(true) as HTMLElement;
          copy.dataset.setIndex = String(track.children.length);
          copy.setAttribute("aria-hidden", "true");
          track.appendChild(copy);
        }
        if (track.children.length < 2) {
          const copy = template.cloneNode(true) as HTMLElement;
          copy.dataset.setIndex = String(track.children.length);
          copy.setAttribute("aria-hidden", "true");
          track.appendChild(copy);
        }
        state[trackIndex].setWidth = setWidth;
        if (state[trackIndex].position >= setWidth) {
          // Moving by a whole set preserves the exact visible content and sway phase.
          state[trackIndex].position %= setWidth;
        }
      });
      refreshHangers();
    };

    ensureCoverage();

    let previousTime = performance.now();
    const startedAt = previousTime;
    let frame = 0;

    const animate = (time: number) => {
      const dt = Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      const seconds = (time - startedAt) / 1000;

      if (!motionOff.matches) {
        state.forEach((trackState, index) => {
          if (!trackState.track || !trackState.setWidth) return;
          const speed = index === 0 ? 54 : 47;
          trackState.position = (trackState.position + speed * dt) % trackState.setWidth;
        const x = trackState.direction > 0
          ? trackState.position - trackState.setWidth
          : -trackState.position;
          trackState.track.style.transform = `translate3d(${x.toFixed(3)}px, 0, 0)`;
        });

        physics.forEach((swing) => {
          const trackSpeed = swing.trackIndex === 0 ? 54 : 47;
          const trackDrive = Math.sin(seconds * (trackSpeed / 32) + swing.phase) * swing.amplitude * 0.22 * swing.direction;
          const air = Math.sin(seconds * 1.12 + swing.phase) * swing.amplitude * 0.68;
          const turbulence = Math.sin(seconds * 1.83 + swing.phase * 1.37) * swing.amplitude * 0.1;
          const target = trackDrive + air + turbulence;
          const dtSafe = Math.max(dt, 1 / 240);
          const acceleration = (target - swing.angle) * 17 - swing.velocity * 7.5;
          swing.velocity += acceleration * dtSafe;
          swing.angle += swing.velocity * dtSafe;
          const sway = `${swing.angle.toFixed(3)}deg`;
          swing.hangers.forEach((hanger) => hanger.style.setProperty("--sway-angle", sway));
        });
      }

      frame = requestAnimationFrame(animate);
    };

    const resizeObserver = new ResizeObserver(ensureCoverage);
    resizeObserver.observe(root);
    window.addEventListener("resize", ensureCoverage, { passive: true });
    frame = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", ensureCoverage);
    };
  }, []);

  return (
    <div ref={rootRef} className="story-marquee-crossing" aria-label="AgentCV workflow and example roles">
      {itemsByTrack.map((items, trackIndex) => (
        <div
          className={`story-marquee story-marquee--${trackIndex === 0 ? "one" : "two"}`}
          key={trackIndex}
        >
          <div className="story-marquee__track" ref={trackIndex === 0 ? firstTrackRef : secondTrackRef}>
            <div className="story-marquee__set">
              <div className="story-marquee__rail" aria-hidden="true" />
              {items.map((item, index) => (
                <div className="story-marquee__unit" key={item}>
                  <span className="story-marquee__grommet" aria-hidden="true" />
                  <span className="story-marquee__hanger" data-track-index={trackIndex} data-sway-index={index}>
                    <span className="story-marquee__hardware">
                      <svg className="story-marquee__s-hook" viewBox="0 0 18 28" aria-hidden="true">
                        <path d="M9 0c5 0 7 4 7 7s-2 5-6 5H8c-4 0-6 3-6 6s2 7 7 7" />
                      </svg>
                      <span className={`story-marquee__lanyard story-marquee__lanyard--${trackIndex === 0 ? "short" : "long"}`} />
                    </span>
                    <span className="story-marquee__board">{item}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
