import type { SVGProps } from "react";
const paths = {
  home: "m3 10 9-7 9 7v11h-6v-7H9v7H3Z",
  book: "M12 5C8 2 4 3 2 4v15c3-2 7-2 10 0 3-2 7-2 10 0V4c-2-1-6-2-10 1Zm0 0v14",
  file: "M5 3h9l5 5v13H5Zm9 0v5h5M8 12h8m-8 4h6",
  study: "m3 8 9-5 9 5-9 5Zm4 3v7c3 2 7 2 10 0v-7m4-3v9",
  shield: "m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6Zm-4 9 3 3 5-6",
  sessions: "M3 4h18v13H3Zm5 17h8m-4-4v4",
  admin: "M4 21v-7h5v7m6 0V3h5v18M4 7h5m6 4h5",
  menu: "M4 6h16M4 12h16M4 18h16",
  account: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-3a8 8 0 0 1 16 0v3",
  appearance: "M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-3-4-6-9-6ZM7 8h.01M12 6h.01M17 8h.01M6 13h.01",
  arrow: "m9 5 7 7-7 7",
  quiz: "M5 4h14v16H5zM8 9l1 1 2-2m2 1h3m-8 6 1 1 2-2m2 1h3",
  crossword: "M3 3h12v6h6v12H9v-6H3zM9 3v12m6-6H3m6 6h12m-6-6v12",
  spark: "M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z",
  check: "m5 12 4 4L19 6",
  repeat: "M19 7a8 8 0 1 0 1 9m-1-13v5h-5",
  evidence: "M4 19v-4m5 4v-7m5 7V9m5 10V5",
} as const;
export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) { return <svg {...props} aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>; }
