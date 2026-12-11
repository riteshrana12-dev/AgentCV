export type InterviewerAvatarState = "idle" | "speaking" | "listening" | "thinking";

type InterviewerAvatarProps = {
  state: InterviewerAvatarState;
};

export function InterviewerAvatar({ state }: InterviewerAvatarProps) {
  const stateLabel =
    state === "idle" ? "Interviewer ready" : `Interviewer ${state}`;

  return (
    <svg
      className="interviewer-avatar size-36 sm:size-40"
      data-state={state}
      viewBox="0 0 240 240"
      role="img"
      aria-label={stateLabel}
      xmlns="http://www.w3.org/2000/svg"
    >
      <g className="interviewer-avatar__speaking-rings" aria-hidden="true">
        <circle cx="120" cy="120" r="94" />
        <circle cx="120" cy="120" r="108" />
      </g>

      <g className="interviewer-avatar__side-waves" aria-hidden="true">
        <rect x="8" y="103" width="4" height="34" rx="2" />
        <rect x="20" y="92" width="4" height="56" rx="2" />
        <rect x="32" y="108" width="4" height="24" rx="2" />
        <rect x="44" y="96" width="4" height="48" rx="2" />
        <rect x="192" y="96" width="4" height="48" rx="2" />
        <rect x="204" y="108" width="4" height="24" rx="2" />
        <rect x="216" y="92" width="4" height="56" rx="2" />
        <rect x="228" y="103" width="4" height="34" rx="2" />
      </g>

      <g className="interviewer-avatar__thinking-orbit" aria-hidden="true">
        <ellipse cx="120" cy="80" rx="94" ry="34" />
        <g className="interviewer-avatar__orbiting-dots">
          <circle cx="120" cy="46" r="5" />
          <circle cx="26" cy="80" r="4" />
          <circle cx="214" cy="80" r="4" />
        </g>
      </g>

      <g className="interviewer-avatar__head">
        <path
          className="interviewer-avatar__antenna"
          d="M120 37V22"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        <circle className="interviewer-avatar__antenna-light" cx="120" cy="20" r="6" />

        <rect
          className="interviewer-avatar__ear"
          x="54"
          y="101"
          width="18"
          height="43"
          rx="8"
        />
        <rect
          className="interviewer-avatar__ear"
          x="168"
          y="101"
          width="18"
          height="43"
          rx="8"
        />
        <rect
          className="interviewer-avatar__ear-light"
          x="61"
          y="111"
          width="4"
          height="23"
          rx="2"
        />
        <rect
          className="interviewer-avatar__ear-light"
          x="175"
          y="111"
          width="4"
          height="23"
          rx="2"
        />

        <path
          className="interviewer-avatar__shell"
          d="M103 40h34c39 0 59 21 59 57v57c0 33-20 51-54 51h-44c-34 0-54-18-54-51V97c0-36 20-57 59-57Z"
        />
        <path
          className="interviewer-avatar__shoulders"
          d="M78 211c5-24 20-34 42-34s37 10 42 34H78Z"
        />
        <rect
          className="interviewer-avatar__face"
          x="72"
          y="76"
          width="96"
          height="100"
          rx="30"
        />

        <path className="interviewer-avatar__brow" d="m91 101 19 2" />
        <path className="interviewer-avatar__brow" d="m130 103 19-2" />
        <circle className="interviewer-avatar__eye" cx="99" cy="120" r="10" />
        <circle className="interviewer-avatar__eye" cx="141" cy="120" r="10" />
        <circle className="interviewer-avatar__eye-glint" cx="96" cy="117" r="2.5" />
        <circle className="interviewer-avatar__eye-glint" cx="138" cy="117" r="2.5" />
        <path className="interviewer-avatar__speaking-eye" d="M90 121q9-12 18 0" />
        <path className="interviewer-avatar__speaking-eye" d="M132 121q9-12 18 0" />

        <g className="interviewer-avatar__listening-mouth" aria-hidden="true">
          <rect x="94" y="151" width="5" height="6" rx="2.5" />
          <rect x="104" y="147" width="5" height="14" rx="2.5" />
          <rect x="114" y="142" width="5" height="24" rx="2.5" />
          <rect x="124" y="145" width="5" height="18" rx="2.5" />
          <rect x="134" y="149" width="5" height="10" rx="2.5" />
          <rect x="144" y="151" width="5" height="6" rx="2.5" />
        </g>
        <path className="interviewer-avatar__smile" d="M98 147q22 19 44 0" />
        <g className="interviewer-avatar__thinking-mouth" aria-hidden="true">
          <circle cx="105" cy="151" r="3" />
          <circle cx="120" cy="151" r="3" />
          <circle cx="135" cy="151" r="3" />
        </g>
      </g>
    </svg>
  );
}
