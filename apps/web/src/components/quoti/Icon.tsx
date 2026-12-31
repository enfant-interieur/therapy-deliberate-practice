const outlines = {
  list: "M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1",
  cards: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  settings:
    "M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  logout: "M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m6-14 5 5-5 5m5-5H9",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7 7-7-7 7-7",
  up: "M12 20V4m-7 7 7-7 7 7",
  down: "M12 4v16m7-7-7 7-7-7",
  open: "M7 17 17 7M7 7h10v10",
  chevron: "m6 9 6 6 6-6",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  moon: "M20.8 13.7A9 9 0 1 1 10.3 3.2 7 7 0 0 0 20.8 13.7Z",
  sun: "M16.5 12A4.5 4.5 0 1 0 7.5 12a4.5 4.5 0 0 0 9 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  bookmark: "M6 3.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V21l-6-4-6 4Z",
  minus: "M5 12h14",
  plus: "M12 5v14m-7-7h14",
  queue: "M3 6h15M3 12h9M3 18h7m7-7v10m-5-5h10",
  check: "m4 12 5 5L20 6",
  close: "M5 5l14 14M5 19 19 5",
  menu: "M3 5.5h18M3 12h18M3 18.5h18",
  chat: "M21 11.5c0 4.4-4.1 8-9 8-1.4 0-2.8-.3-4-.8l-5 1.8 1.4-4.7A7.4 7.4 0 0 1 3 11.5c0-4.4 4.1-8 9-8s9 3.6 9 8ZM8 10h8m-8 3.5h4",
  spark:
    "M9 4.5c1.2 6.3 2.2 7.3 8.5 8.5-6.3 1.2-7.3 2.2-8.5 8.5C7.8 15.2 6.8 14.2.5 13 6.8 11.8 7.8 10.8 9 4.5ZM18 1v7m-3.5-3.5h7M20 16v5m-2.5-2.5h5",
  cube: "m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5m-9 5v10",
  steps: "M3 7h12a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h12m-3-3 3 3-3 3M3 4v6",
  calendar:
    "M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1ZM3 10h18M8 3v4m8-4v4m-8 8 2.5 2.5 5-5",
  retry: "M3 4v6h6m-6 0A9 9 0 1 1 5.5 18",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3.5 2",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21c0-8 16-8 16 0",
  award:
    "M7 3h10v6c0 7-10 7-10 0ZM7 5H3c0 4 1 6 5 6m9-6h4c0 4-1 6-5 6m-4 4v5m-4 1h8",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9.2 9a3 3 0 0 1 5.7 1c0 2-2.9 2-2.9 4m0 3h.01",
} as const;

export function Icon({
  name,
  size = 20,
  filled = false,
}: {
  name: keyof typeof outlines;
  size?: number;
  filled?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={outlines[name]} />
    </svg>
  );
}
