// ONE place to restyle everything: colors, font, caption style, safe zone, timing.
export const theme = {
  colors: {
    bg: '#0A0A0B',
    text: '#FFFFFF',
    highlight: '#FFD60A',      // current caption word, counter accents
    accent: '#E5372A',         // channel red: lower-third bar, subscribe button
    outline: '#000000',        // caption outline
    panel: 'rgba(10,10,11,0.82)',
    muted: '#B9B2A8',
  },
  font: {
    family: 'Cairo',           // must match a file in public/fonts (see fonts below)
    files: [
      {file: 'fonts/Cairo-Bold.ttf', weight: '700'},
      {file: 'fonts/Cairo-Black.ttf', weight: '900'},
    ],
  },
  captions: {
    fontSize: 76,              // max size; shrinks automatically for long groups
    minFontSize: 58,
    weight: 900,
    outlinePx: 10,             // dark outline thickness
    minWords: 3,
    maxWords: 5,
    maxChars: 30,              // per group, keeps it to 2 lines max
    maxLines: 2,
    breakOnGapSec: 0.6,        // start a new group after a pause
    bottomOffset: 0,           // extra px above the bottom safe line
  },
  hook: {fontSize: 112, weight: 900, wordStaggerFrames: 5, pushInScale: 1.08},
  safe: {left: 90, right: 90, top: 250, bottom: 380},   // platform UI zones (px)
  video: {width: 1080, height: 1920, fps: 30},
} as const;
export type Theme = typeof theme;
