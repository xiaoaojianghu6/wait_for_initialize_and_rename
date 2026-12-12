/** 队友原型 app.js 里那套 24×24 线条图标，原样搬过来，避免重复造图形。 */
const PATHS: Record<string, string> = {
  plus: '<path d="M12 4v16M4 12h16"/>',
  minus: '<path d="M4 12h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6z"/>',
  footsteps: '<path d="M7 3c-3 0-3 5-2 7s4 1 4-2S9 3 7 3Zm10 7c-3 0-3 5-2 7s4 1 4-2-1-5-2-5ZM5 14h4v5H5zm10 7h4"/>',
  badge: '<path d="m12 2 3 4 5 1-1 5 1 5-5 1-3 4-3-4-5-1 1-5-1-5 5-1z"/><path d="m8 12 3 3 5-6"/>',
  pin: '<path d="M19 9c0 6-7 12-7 12S5 15 5 9a7 7 0 1 1 14 0Z"/><circle cx="12" cy="9" r="2"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  fit: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/><path d="m8 8 8 8m0-8-8 8"/>',
  heart: '<path d="M20.8 4.7a5.1 5.1 0 0 0-7.2 0L12 6.3l-1.6-1.6a5.1 5.1 0 0 0-7.2 7.2L12 21l8.8-9.1a5.1 5.1 0 0 0 0-7.2Z"/>',
  crown: '<path d="m3 6 5 4 4-7 4 7 5-4-2 13H5z"/><path d="M6 15h12"/>',
  back: '<path d="m14 5-7 7 7 7M7 12h14"/>',
  direction: '<path d="m21 3-7 18-4-7-7-4zM10 14l6-6"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  book: '<path d="M12 6C8 3 4 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-2-1-6-1-10 2Zm0 0v15"/><path d="m5 8 4 1m6 0 4-1m-14 4 4 1m6 0 4-1"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6"/>',
  save: '<path d="M4 3h14l3 3v15H3V3Zm3 0v7h10V3M7 21v-8h10v8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  flag: '<path d="M5 22V3h15l-3 5 3 5H5"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  // 天气条：与 open-meteo weather_code 对应（云/雨/雪/雾/雷/月）
  cloud: '<path d="M7 18a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18 11.5 3.5 3.5 0 0 1 17.5 18Z"/>',
  'cloud-sun': '<path d="M8 5.5a3 3 0 0 1 5.6 1.2M10 2v1.5M4.8 4.3l1 1M15.2 4.3l-1 1M3 9h1.5"/><path d="M8 19a3.5 3.5 0 1 1 .5-6.97A4.5 4.5 0 0 1 17 13.3 3 3 0 0 1 16.5 19Z"/>',
  rain: '<path d="M7 15a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18 8.5 3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  drizzle: '<path d="M7 15a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18 8.5 3.5 3.5 0 0 1 17.5 15Z"/><path d="M8.5 17.5v2M12 17.5v2M15.5 17.5v2"/>',
  snow: '<path d="M7 14a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18 7.5 3.5 3.5 0 0 1 17.5 14Z"/><path d="M8 18h.01M12 20h.01M16 18h.01M10 21h.01M14 21h.01"/>',
  fog: '<path d="M7 12a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18 5.5 3.5 3.5 0 0 1 17.5 12Z"/><path d="M5 16h14M7 19h11"/>',
  bolt: '<path d="M7 14a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18 7.5 3.5 3.5 0 0 1 17.5 14Z"/><path d="m13 16-2 4h3l-2 4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] ?? PATHS.pin }}
    />
  );
}
