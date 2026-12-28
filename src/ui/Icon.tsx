/** Thin line icons, drawn on a grid of 24. They only accompany a text, so they carry no name. */
const PATHS = {
  alert: 'M12 4 2.5 20h19zM12 10v4.5M12 17.3h.01',
  archive: 'M3.5 4h17v5h-17zM5.5 9v11h13V9M10 13h4',
  arrowDown: 'M12 5v14m6-6-6 6-6-6',
  arrowLeft: 'M19 12H5m6-6-6 6 6 6',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  back: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  backup: 'M12 4v11m-5-5 5 5 5-5M4 20h16',
  bulb: 'M9 17h6m-5 3.5h4M12 3.5a5.5 5.5 0 0 0-3 10.1V17h6v-3.4a5.5 5.5 0 0 0-3-10.1z',
  calculator: 'M6 3h12v18H6zM9 7h6M9 11.5h.01M12 11.5h.01M15 11.5h.01M9 15h.01M12 15h.01M15 15h.01',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8 3.5V8m8-4.5V8',
  chart: 'M4 4v16h16M8.5 16v-4m4 4V8m4 8v-6',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  chevronDown: 'm6 9.5 6 6 6-6',
  blocked: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5v5.5M12 16.5h.01',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5',
  compare: 'M4 5h6v14H4zM14 5h6v14h-6zM12 3v18',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  document: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6m-6 4h6',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff:
    'M4 4l16 16M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.9 3.5M6.2 7.8A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  forward: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  import: 'M12 15V4M7 9l5-5 5 5M4 20h16',
  library: 'M5 4h13v16H6.5A1.5 1.5 0 0 1 5 18.5zM5 18.5A1.5 1.5 0 0 1 6.5 17H18M9 8h5',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  // A screen with a play button.
  present: 'M3 4.5h18v12H3zM8 20.5h8m-4-4v4M10.5 8v5l4-2.5z',
  // A pair of scales.
  negotiate: 'M12 4v16m-4 0h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z',
  message: 'M4 5h16v11H11l-5 4v-4H4zM8 9h8m-8 3h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6',
  plus: 'M12 5v14M5 12h14',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  reply: 'M4 5h16v11H11l-5 4v-4H4zM8.5 10.5l2.5 2.5 4.5-4.5',
  revision: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5',
  settings:
    'M4 7h9m4 0h3M4 17h3m4 0h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  template: 'M7 4h10v16l-5-4-5 4z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20.5 20.5',
  globe:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c-4.7 5-4.7 13 0 18M12 3c4.7 5 4.7 13 0 18',
  trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5m4-5v5',
  wallet: 'M4 8h16v11H4zM4 8l12-4v4M16 13.5h.01',
  cross: 'm6 6 12 12M18 6 6 18',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`size-4 shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A pen nib, also the favicon. */
export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="size-8 shrink-0">
      <rect width="32" height="32" rx="8" className="fill-brand" />
      <path
        d="M16 5.5c3.2 3.7 5.5 7.4 5.5 11.2 0 2-.7 3.7-1.7 5.3h-7.6c-1-1.6-1.7-3.3-1.7-5.3 0-3.8 2.3-7.5 5.5-11.2z"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M16 7v8" stroke="#fff" strokeWidth="2" />
      <circle cx="16" cy="16.5" r="1.9" fill="#fff" />
      <path d="M12.2 25.5h7.6" stroke="#e39a72" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
