import {Line, Rect, Txt, makeScene2D} from '@motion-canvas/2d';
import {all, createRefArray, easeOutBack, easeInOutCubic, waitFor} from '@motion-canvas/core';
import {theme} from '../theme';
import {addBackground, addTitle, rtl, wrapPx} from './common';
import data from '../../data/chain.json';

// Cause -> effect chain: 3..5 boxes top to bottom; box scales in, arrow draws, last box turns red.
export default makeScene2D(function* (view) {
  addBackground(view);
  const title = addTitle(view, data.title);
  const steps = data.steps.slice(0, 5);
  const n = steps.length;
  const top = theme.safe.top + 250, bottom = theme.safe.bottom - 40;
  const gap = 90;                                     // room for an arrow
  const boxH = Math.min(190, (bottom - top - gap * (n - 1)) / n);
  const ys = steps.map((_, i) => top + boxH / 2 + i * (boxH + gap));

  const boxes = createRefArray<Rect>();
  const arrows = createRefArray<Line>();
  steps.forEach((s, i) => {
    view.add(
      <Rect ref={boxes} y={ys[i]} width={870} height={boxH} radius={36} fill={theme.panel} stroke={theme.text} lineWidth={theme.line - 4} scale={0}>
        <Txt {...rtl} text={wrapPx(s, 900, Math.max(theme.minText, Math.min(76, boxH * 0.42)), 780)} fontWeight={900} fontSize={Math.max(theme.minText, Math.min(76, boxH * 0.42))} fill={theme.text}
          textAlign={'center'} lineHeight={Math.round(Math.max(theme.minText, Math.min(76, boxH * 0.42)) * 1.25)} />
      </Rect>,
    );
    if (i < n - 1) {
      const y1 = ys[i] + boxH / 2 + 12, y2 = ys[i + 1] - boxH / 2 - 12;
      view.add(<Line ref={arrows} points={[[0, y1], [0, y2]]} stroke={theme.accent} lineWidth={theme.line} lineCap={'round'} endArrow arrowSize={30} end={0} />);
    }
  });

  if (title()) yield* title().opacity(1, 0.4);
  for (let i = 0; i < n; i++) {
    yield* boxes[i].scale(1, 0.4, easeOutBack);
    yield* waitFor(0.4);
    if (i < n - 1) yield* arrows[i].end(1, 0.4, easeInOutCubic);
  }
  const last = boxes[n - 1];
  yield* all(last.fill(theme.red, 0.4), last.stroke(theme.accent, 0.4), last.scale(1.06, 0.2).to(1, 0.2));
  yield* waitFor(1.5);
});
