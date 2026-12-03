import {Circle, Line, Node, Txt, makeScene2D} from '@motion-canvas/2d';
import {all, createRefArray, easeOutBack, easeInOutCubic, waitFor} from '@motion-canvas/core';
import {theme} from '../theme';
import {addBackground, addTitle, ar, rtl, wrapPx} from './common';
import data from '../../data/timeline.json';

// Vertical timeline, RTL: axis + dots on the right, a year column next to it, the label in the wide space
// to the left. Row heights and spacing come from measured text, so up to 6 events fit inside the safe zone.
export default makeScene2D(function* (view) {
  addBackground(view);
  const title = addTitle(view, data.title);
  const events = data.events.slice(0, 6);
  const n = events.length;
  const axisX = theme.safe.right - 40;                       // 410
  const yearRight = axisX - 56;
  const yearSize = 72, labelSize = theme.minText, lineH = 72;
  // year sits above its label; both right-aligned to the same edge next to the axis
  const labelRight = yearRight;
  const labelW = labelRight - theme.safe.left - 10;
  const yearH = 74;
  const labels = events.map((e) => wrapPx(e.label, 700, labelSize, labelW));
  const heights = labels.map((l) => yearH + l.split('\n').length * lineH);

  const top = theme.safe.top + 150, bottom = theme.safe.bottom - 10;
  const free = bottom - top - heights.reduce((a, b) => a + b, 0);
  const gap = n > 1 ? Math.max(8, Math.min(110, free / (n - 1))) : 0;
  if (free < gap * (n - 1)) console.warn('timeline: labels too long to fit, shorten them');
  const rowTop: number[] = []; let y = top;
  heights.forEach((h) => { rowTop.push(y); y += h + gap; });
  const dotY = rowTop.map((t) => t + yearH / 2);              // dot level with the year

  const segs = createRefArray<Line>();
  const dots = createRefArray<Circle>();
  const rows = createRefArray<Node>();
  for (let i = 0; i < n - 1; i++)
    view.add(<Line ref={segs} points={[[axisX, dotY[i]], [axisX, dotY[i + 1]]]} stroke={theme.text} lineWidth={theme.line} lineCap={'round'} end={0} />);
  events.forEach((e, i) => {
    view.add(<Circle ref={dots} x={axisX} y={dotY[i]} size={58} fill={theme.accent} stroke={'#000'} lineWidth={6} scale={0} />);
    view.add(
      <Node ref={rows} y={rowTop[i]} x={-40} opacity={0}>
        <Txt {...rtl} text={ar(e.year)} fontWeight={900} fontSize={yearSize} fill={theme.accent} offsetX={1} offsetY={-1}
          x={yearRight} y={(yearH - yearSize * 1.3) / 2} stroke={'#000'} lineWidth={8} strokeFirst />
        <Txt {...rtl} text={labels[i]} fontWeight={700} fontSize={labelSize} lineHeight={lineH} fill={theme.text}
          textAlign={'right'} offsetX={1} offsetY={-1} x={labelRight} y={yearH - 6} stroke={'#000'} lineWidth={7} strokeFirst />
      </Node>,
    );
  });

  if (title()) yield* title().opacity(1, 0.4);
  for (let i = 0; i < n; i++) {
    yield* all(dots[i].scale(1, 0.35, easeOutBack), rows[i].opacity(1, 0.35), rows[i].x(0, 0.35));
    yield* waitFor(0.35);
    if (i < n - 1) yield* segs[i].end(1, 0.45, easeInOutCubic);
  }
  yield* waitFor(1.5);
});
