const images = {
  home:<><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/></>,
  map:<><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/></>,
  target:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
  shirt:<path d="m8 4-5 3-1 4 4 2 1-2v9h10v-9l1 2 4-2-1-4-5-3c0 4-8 4-8 0z"/>,
  user:<><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/></>,
  star:<path d="m12 2 3 6.5 7 .9-5 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5-5 7-.9Z"/>,
  flame:<path d="M12 2c1 5 7 6 7 12a7 7 0 0 1-14 0c0-2 1-4 3-6-.2 3 1 4 2 4 1-2 3-4 2-10Z"/>,
  coin:<><circle cx="12" cy="12" r="9"/><path d="M12 7v10m-2-8 2-2"/></>,
  calculator:<><rect x="5" y="2.5" width="14" height="19" rx="3"/><path d="M8 7h8M8 11h1m6 0h1m-8 4h1m6 0h1m-8 3h1m6 0h1"/></>,
  book:<><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zm0 0v15"/></>,
  flask:<path d="M9 3h6m-5 0v7l-6 8a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-8V3M8 15h8"/>,
  chart:<><path d="M4 4v16h16M7 15l4-4 4 2 5-6m-4 0h4v4"/></>,
  bolt:<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>,
  arrow:<path d="M4 12h15m-6-6 6 6-6 6"/>,
  chevron:<path d="m9 6 6 6-6 6"/>,
  check:<path d="m4 12 5 5L20 6"/>,
  lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  sound:<><path d="M3 9v6h4l5 4V5L7 9Zm13 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/></>,
  mute:<><path d="M3 9v6h4l5 4V5L7 9Zm13 0 5 6m0-6-5 6"/></>,
  moon:<path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/>,
  sun:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/></>,
  calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h2m3 0h2m3 0h1"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  spark:<path d="m12 2 2.7 7.3 7.3 2.7-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7z"/>,
  close:<path d="m6 6 12 12M6 18 18 6"/>,
  gift:<><rect x="4" y="8" width="16" height="4" rx="1"/><path d="M6 12v8h12v-8M12 8v12m0-12H8a2 2 0 1 1 2-2Zm0 0h4a2 2 0 1 0-2-2Z"/></>
};

export function Icon({ name, size = 22, fill = 'none' }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{images[name] ?? images.spark}</svg>;
}
