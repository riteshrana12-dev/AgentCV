export type InterviewerAvatarState = "idle" | "speaking" | "listening" | "thinking";

type InterviewerAvatarProps = {
  state: InterviewerAvatarState;
};

export function InterviewerAvatar({ state }: InterviewerAvatarProps) {
  const stateLabel =
    state === "idle" ? "Interviewer ready" : `Interviewer ${state}`;

  return (
    <svg
      className="interviewer-avatar block size-56 shrink-0 sm:size-72 lg:size-80"
      data-state={state}
      viewBox="0 0 240 240"
      role="img"
      aria-label={stateLabel}
      xmlns="http://www.w3.org/2000/svg"
    >
      <g className="interviewer-avatar__head">
        <path
          d="M65 205c0-30 110-30 110 0"
          fill="var(--muted)"
          stroke="var(--primary)"
          strokeWidth="2"
        />
        <rect
          x="75"
          y="65"
          width="90"
          height="100"
          rx="42"
          fill="var(--background)"
          stroke="var(--primary)"
          strokeWidth="3"
        />
        <rect x="85" y="85" width="70" height="45" rx="20" fill="var(--muted)" />
        <ellipse className="interviewer-avatar__eye" cx="103" cy="108" rx="6" ry="8" fill="var(--primary)" />
        <ellipse className="interviewer-avatar__eye" cx="137" cy="108" rx="6" ry="8" fill="var(--primary)" />
        <rect
          className="interviewer-avatar__mouth"
          x="108"
          y="139"
          width="24"
          height="7"
          rx="3.5"
          fill="var(--primary)"
        />
        <rect className="interviewer-avatar__sensor" x="66" y="100" width="6" height="26" rx="3" fill="var(--primary)" />
        <rect className="interviewer-avatar__sensor" x="168" y="100" width="6" height="26" rx="3" fill="var(--primary)" />
      </g>

      <g className="interviewer-avatar__thinking" aria-hidden="true">
        <circle cx="103" cy="46" r="4" fill="var(--primary)" />
        <circle cx="120" cy="39" r="4" fill="var(--primary)" />
        <circle cx="137" cy="46" r="4" fill="var(--primary)" />
      </g>

      <g className="interviewer-avatar__equalizer" fill="var(--primary)" aria-hidden="true">
        <rect className="interviewer-avatar__wave interviewer-avatar__wave--one" x="108" y="185" width="4" height="12" rx="2" />
        <rect className="interviewer-avatar__wave interviewer-avatar__wave--two" x="118" y="182" width="4" height="18" rx="2" />
        <rect className="interviewer-avatar__wave interviewer-avatar__wave--three" x="128" y="185" width="4" height="12" rx="2" />
      </g>
    </svg>
  );
}
