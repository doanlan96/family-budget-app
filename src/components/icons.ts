/** Inline SVG icon set (24x24, stroke from currentColor). Ported from design/prototype/js/icons.js. */

const path = (d: string): string => `<path d="${d}"/>`
const circle = (cx: number, cy: number, r: number): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}"/>`
const dot = (cx: number, cy: number, r: number): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="currentColor" stroke="none"/>`
const rect = (x: number, y: number, w: number, h: number, rx: number): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`

export const ICONS = {
  plus: path('M12 5v14M5 12h14'),
  close: path('M6 6l12 12M18 6L6 18'),
  check: path('M5 12.5l4.5 4.5L19 7.5'),
  chevL: path('M15 5l-7 7 7 7'),
  chevR: path('M9 5l7 7-7 7'),
  down: path('M12 5v14M6 13l6 6 6-6'),
  calendar: rect(4, 4.5, 16, 15.5, 2.5) + path('M4 10h16M8.5 3v3M15.5 3v3'),
  chart: path('M5 20V11M12 20V5M19 20v-7'),
  target: circle(12, 12, 9) + circle(12, 12, 5) + circle(12, 12, 1),
  sliders: path('M4 7h9M17 7h3M4 17h3M11 17h9') + circle(15, 7, 2) + circle(9, 17, 2),
  tag: path('M3 12V4h8l10 10-8 8L3 12z') + circle(7.5, 8.5, 1.2),
  repeat: path('M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3'),
  palette:
    path(
      'M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z',
    ) +
    dot(7.5, 11, 1) +
    dot(10, 7, 1) +
    dot(15, 7, 1),
  phone: rect(7, 2.5, 10, 19, 2.5) + path('M11 18.5h2'),
  moreV: dot(12, 5.5, 1.5) + dot(12, 12, 1.5) + dot(12, 18.5, 1.5),
  plusSquare: rect(3, 3, 18, 18, 4) + path('M12 8v8M8 12h8'),
  share: path(
    'M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1',
  ),
  download: path('M12 4v11M7 11l5 5 5-5M4 20h16'),
  sync: path('M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5'),
} as const

export type IconName = keyof typeof ICONS
