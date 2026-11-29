/** Pictogrammes au trait, dessinés pour Bingo (aucun émoji). */
const PATHS: Record<string, string> = {
  home: 'M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z',
  search: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm5.3-2.2L21 21',
  message: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-4.2 3.5V16H5.5A1.5 1.5 0 0 1 4 14.5z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8.5c.6-3.6 3.6-6 7.5-6s6.9 2.4 7.5 6',
  bell: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  camera: 'M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.4-2h5.6l1.4 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  image: 'M4.5 5h15a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-15a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5ZM4 16l4.5-4.5 4 4L15 13l5 5M15.5 9.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  text: 'M5 6h14M5 10.5h14M5 15h9M5 19.5h6',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  locate: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm0-3.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 2v3M12 19v3M2 12h3M19 12h3',
  arrowRight: 'M4.5 12h15m-6-6 6 6-6 6',
  arrowLeft: 'M19.5 12h-15m6-6-6 6 6 6',
  chevronRight: 'm9 5 7 7-7 7',
  chevronDown: 'm5 9 7 7 7-7',
  check: 'm4.5 12.5 5 5 10-11',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13.5V12l3 2',
  calendar: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4',
  flag: 'M5.5 21V4.5M5.5 4.5h11l-2 4 2 4h-11',
  shield: 'M12 3.5 19 6v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6z',
  archive: 'M4 5h16v4H4zM5.5 9v10h13V9M10 13h4',
  trash: 'M5 7h14M9.5 7V5h5v2M7 7l1 13h8l1-13',
  edit: 'M4.5 19.5h4l10-10-4-4-10 10zM13 7l4 4',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  lock: 'M6.5 10.5h11v9.5h-11zM8.5 10.5V8a3.5 3.5 0 1 1 7 0v2.5',
  box: 'M4 7.5 12 4l8 3.5v9L12 20l-8-3.5zM4 7.5l8 3.5 8-3.5M12 11v9',
  tag: 'M3.5 12.5V4.5h8l9 9-8 8zM8 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  handshake: 'M3 11.5 7 7.5l3 1.5 2-1.5 4.5 3.5M3 11.5l5.5 5.5c.8.8 2 .8 2.8 0l5.7-5.7M21 11l-4-3.5-2 1M13 15l1.5 1.5M11 17l1.5 1.5',
  send: 'M4 12 20 4l-4 16-4.5-6.5zM11.5 13.5 20 4',
  share: 'M12 15V4m-4 4 4-4 4 4M5 13v6.5h14V13',
  logout: 'M15 4.5h4.5v15H15M10 8l-4 4 4 4M6 12h10',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.5 7.5 0 0 1-2.1 1.2l-.3 2h-4l-.3-2a7.5 7.5 0 0 1-2.1-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-2.4L2.4 10l2-3.4 1.9.7a7.5 7.5 0 0 1 2.1-1.2l.3-2h4l.3 2a7.5 7.5 0 0 1 2.1 1.2l1.9-.7 2 3.4-1.6 1.1a7.6 7.6 0 0 1 0 2.4Z',
  filter: 'M4 6h16M7 12h10M10 18h4',
  wifiOff: 'M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4.6-2.4M19 12.5a10 10 0 0 0-2-1.5M12 20h.01',
  star: 'm12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.6 5.6l12.8 12.8',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'size-5', strokeWidth = 1.6, label }: { name: IconName | string; className?: string; strokeWidth?: number; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path d={PATHS[name] ?? PATHS.box} />
    </svg>
  );
}
