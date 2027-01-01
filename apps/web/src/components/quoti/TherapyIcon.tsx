// Quoti Therapy pictograms. A 36-unit grid keeps the hand-drawn contours
// and the small details of the two-chair mark readable in a compact control.
const paper = "#fff8e8";
const butter = "#ffce69";
const peach = "#ff9878";
const sky = "#97c8f6";
const lilac = "#b8afea";
const ink = "#312b4d";

const drawings = {
  menu: (
    <>
      <rect x="3" y="5" width="30" height="5.4" rx="2.7" fill={peach} />
      <rect x="3" y="15.3" width="23" height="5.4" rx="2.7" fill={butter} />
      <rect x="3" y="25.6" width="30" height="5.4" rx="2.7" fill={sky} />
    </>
  ),
  library: (
    <>
      <path fill={sky} d="M3 11Q10 8 18 13q7-5 15-2v19q-8-2-15 1-7-3-15-1Z" />
      <path fill={paper} d="M6 6Q14 5 18 10q4-5 12-4v20q-7-1-12 3-6-4-12-3Z" />
      <path d="M18 11v17M10 13l4 1m-4 4 4 1m8 0 4-1" strokeWidth="1.65" />
      <path
        fill={peach}
        d="M21 5.7 26 4v11l-2.5-1.7L21 16Z"
        strokeWidth="1.6"
      />
    </>
  ),
  daily: (
    <>
      <path
        fill={butter}
        d="M6 12Q5 6 11 6h15q5 0 5 5v16q0 4-4 4H9q-4 0-4-4Z"
      />
      <path fill={paper} d="M5 13h26v10l-8 8H9q-4 0-4-4Z" />
      <path fill={peach} d="M23 31v-5q0-3 3-3h5Z" />
      <path d="M12 3v6m12-6v6M11 21l3.8 3.7L22 17" strokeWidth="2.6" />
    </>
  ),
  room: (
    <>
      <path fill={butter} d="M5 26 18 20l14 6-14 7Z" strokeWidth="1.7" />
      <path d="m11 24-1 4m15-4 1 4" strokeWidth="2.6" />
      <path fill={peach} d="M8 21 7 11q0-7 7-7h8q7 0 7 7l-1 10" />
      <path fill={paper} d="M12 18q-2-9 5-7l5 1q4 .8 1 7Z" strokeWidth="1.65" />
      <path fill={butter} d="M10 21q0-4 4-4h8q4 0 4 4v3H10Z" />
      <path
        fill={peach}
        d="M7 14q4 0 4 4v3h14v-3a4 4 0 1 1 8 0l-1 5q-.6 3-4 3H8q-3.4 0-4-3l-1-5q0-4 4-4Z"
      />
    </>
  ),
  paths: (
    <>
      <path d="M16 6h4v25h-4z" fill={butter} />
      <path fill={sky} d="M7 5h20l6 5-6 5H7q-1 0-1-1V6q0-1 1-1Z" />
      <path fill={peach} d="M10 17h18v9H10l-7-4.5Z" />
      <path d="M17 10h9m-14 11.5h6M9 32q9-3 18 0" strokeWidth="1.7" />
    </>
  ),
  games: (
    <>
      <path
        d="m5 10 12-6q1-.5 2 0l12 6q1 1 1 2v12q0 1-1 2l-12 6q-1 .5-2 0L5 26q-1.5-.7-1.5-2.4V12.4Q3.5 11 5 10Z"
        fill={lilac}
      />
      <path d="m4.6 10.5 12.7-6.6q.7-.4 1.4 0l12.7 6.6L18 17Z" fill={paper} />
      <path d="M18 17v15l13-6q1-.8 1-2V11Z" fill={peach} />
      <g stroke="none" fill={ink}>
        <ellipse cx="18" cy="10" rx="2.9" ry="1.75" />
        <circle cx="8.5" cy="17.2" r="1.7" />
        <circle cx="13.2" cy="25" r="1.7" />
        <circle cx="22.4" cy="25.7" r="1.6" />
        <circle cx="25.5" cy="21" r="1.6" />
        <circle cx="28.4" cy="16.6" r="1.6" />
      </g>
    </>
  ),
  plan: (
    <>
      <rect x="6" y="4" width="23" height="28" rx="4" fill={lilac} />
      <path fill={paper} d="M11 4h14q4 0 4 4v20q0-2-3-2H11Z" />
      <path d="M15 10h9m-9 5h5M4 11h4m-4 6h4m-4 6h4" strokeWidth="1.8" />
      <path fill={butter} d="m20 25 9-11q3-3 5 1l-1 2-9 11-6 3Z" />
      <path d="m20 25 4 3m3.2-11 4 3" strokeWidth="1.6" />
    </>
  ),
  history: (
    <>
      <path fill={sky} d="M6 9h18q4 0 4 4v14q0 4-4 4H8q-4 0-4-4V12q0-3 2-3Z" />
      <path fill={paper} d="M7 7q1-3 5-2l15 2q3 .5 3 4l-2 16L5 24Z" />
      <path d="M10 11l9 1m-10 4 6 .8m-6.6 4 3.5.5" strokeWidth="1.65" />
      <circle cx="24" cy="23" r="9.2" fill={butter} />
      <path d="M24 18v5l-3.8 2.6" strokeWidth="2.2" />
    </>
  ),
  leaders: (
    <>
      <path
        d="m11 19-4 13 6.5-3 3 4 3-12m5-2 4 13-6.5-3-3.2 4-3.1-12"
        fill={sky}
      />
      <path
        fill={butter}
        d="M14 5q4-5 8 0 7-1.5 6 5 6 4 0 8 1 6-5 6-5 6-10 0-6 .4-5-6-6-4 0-8-1-6.5 6-5Z"
      />
      <path
        fill={paper}
        strokeWidth="1.6"
        d="m18 8 2.2 4.5 5 .6-3.7 3.5.8 5-4.3-2.4-4.3 2.4.9-5-3.8-3.5 5-.6Z"
      />
    </>
  ),
  profile: (
    <>
      <rect x="4" y="6" width="28" height="24" rx="6" fill={sky} />
      <circle cx="18" cy="15" r="5" fill={paper} />
      <path d="M9 30q1-9 9-9t9 9Z" fill={peach} />
      <path d="M15 4h6v5h-6Z" fill={butter} strokeWidth="1.7" />
    </>
  ),
  settings: (
    <>
      <rect x="4" y="5" width="28" height="26" rx="6" fill={paper} />
      <path d="M10 12h16M10 24h16" />
      <circle cx="14" cy="12" r="4" fill={peach} />
      <circle cx="22" cy="24" r="4" fill={sky} />
    </>
  ),
  help: (
    <>
      <path
        fill={lilac}
        d="M4 16 Q4 4 18 4t14 12q0 11-11 12l-7 5v-5Q4 26 4 16Z"
      />
      <path d="M13 13q.4-4.2 5-4.2 5 0 5 4.2c0 4-5 3-5 6" strokeWidth="2.5" />
      <circle cx="18" cy="23" r="1.7" stroke="none" fill={ink} />
    </>
  ),
  admin: (
    <>
      <path d="M5 8q8 0 13-5 5 5 13 5v7q0 13-13 18Q5 28 5 15Z" fill={sky} />
      <rect x="11" y="15" width="14" height="10" rx="3" fill={butter} />
      <path d="M14 15v-2a4 4 0 0 1 8 0v2m-4 4v2" />
    </>
  ),
  language: (
    <>
      <path fill={sky} d="M13 15h16q4 0 4 4v7q0 4-4 4h-2v4l-7-4h-7Z" />
      <path
        fill={paper}
        d="M7 3h12q4 0 4 4v12q0 3-4 3h-5l-7 5v-5q-4 0-4-4V7q0-4 4-4Z"
      />
      <path
        d="m8 17 4.8-10 5 10m-8-3h6.3m4.7 11H28m-1.5-4L29 25"
        strokeWidth="1.9"
      />
    </>
  ),
  account: (
    <>
      <path fill={sky} d="M9 31V6q0-2 2-2h16q2 0 2 2v25Z" />
      <path fill={butter} d="m15 8 14-4v27l-14 2Z" />
      <circle fill={ink} cx="19" cy="21" r="1.4" stroke="none" />
      <path d="M2 19h10m-4-4 4 4-4 4" strokeWidth="2.55" />
    </>
  ),
  exit: (
    <>
      <path fill={peach} d="M6 5h14v26H6q-2 0-2-2V7q0-2 2-2Z" />
      <path d="M13 15h12v-5l9 8-9 8v-5H13Z" fill={paper} />
    </>
  ),
  sample: (
    <>
      <path fill={sky} d="M13 13H27q6 0 6 6v3q0 4-5 5v5l-7-5h-6q-5 0-5-6Z" />
      <path
        fill={paper}
        d="M9 5h10q6 0 6 6v4q0 6-6 6h-5l-7 5v-5q-5-1-5-6v-4q0-6 7-6Z"
      />
      <path d="M8 11h11m-11 5h6" strokeWidth="2.1" />
    </>
  ),
  search: (
    <>
      <path fill={peach} d="m21 25 4-4 7 7q2 4-3 5Z" />
      <circle cx="15" cy="15" r="11" fill={sky} />
      <path d="M9 14q.7-4 5-5" strokeWidth="2.7" stroke={paper} />
    </>
  ),
  sun: (
    <>
      <circle cx="18" cy="18" r="9" fill={butter} />
      <path
        d="M18 2v3m0 26v3M2 18h3m26 0h3M7 7l2 2m18 18 2 2M7 29l2-2M27 9l2-2"
        strokeWidth="2.7"
      />
      <path d="M13 17q.3-3 4-4" stroke={paper} />
    </>
  ),
  moon: (
    <>
      <path d="M19 4a14 14 0 1 0 13 18Q17 25 19 4Z" fill={butter} />
      <circle cx="27" cy="10" r="3" fill={lilac} strokeWidth="1.6" />
      <path d="M10 17q.1-3 3-5" stroke={paper} strokeWidth="2.8" />
    </>
  ),
} as const;

export type TherapyIconName = keyof typeof drawings;

export function TherapyIcon({
  name,
  size = 30,
}: {
  name: TherapyIconName;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      className="therapy-icon"
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      stroke={ink}
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawings[name]}
    </svg>
  );
}
