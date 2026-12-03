// One place for the look. Canvas coordinates are centered: x -540..540, y -960..960.
export const theme = {
  font: 'Cairo',
  navy: '#0B1630',
  accent: '#FFD60A',      // the one accent color
  red: '#E5372A',         // only for the final box of the chain
  text: '#FFFFFF',
  muted: '#C9CFDA',
  panel: 'rgba(11,22,48,0.88)',
  line: 14,               // thick rounded lines
  minText: 64,            // nothing smaller than this
  // safe zone (px from edges): left/right 90, top 250, bottom 380
  safe: {left: -450, right: 450, top: -710, bottom: 580},
};
// Background: ?bg=navy or ?bg=transparent (default) on the render page / editor URL.
export const background = (): 'navy' | 'transparent' =>
  (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('bg') === 'navy') ? 'navy' : 'transparent';
