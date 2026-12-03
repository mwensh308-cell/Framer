import {Circle, Line, Node, Rect, Txt, makeScene2D} from '@motion-canvas/2d';
import {all, createRefArray, easeOutBack, easeInOutCubic, sequence, waitFor, Vector2} from '@motion-canvas/core';
import {theme} from '../theme';
import {addBackground, addTitle, ar, rtl} from './common';
import data from '../../data/relations.json';

type Person = {id: string; name: string; initials: string};
type Link = {from: string; to: string; label: string; kind?: 'friend' | 'enemy' | 'partner'};

// Relationship map: 2..5 avatars on a circle, labeled lines between them.
// kind: friend = white, enemy = accent yellow, partner = white dashed.
export default makeScene2D(function* (view) {
  addBackground(view);
  const title = addTitle(view, data.title);
  const people = (data.people as Person[]).slice(0, 5);
  const links = data.links as Link[];
  const n = people.length;
  const R = 110;                                   // avatar radius
  const center = new Vector2(0, 40);
  const ring = n === 2 ? 270 : 330;
  const pos = new Map<string, Vector2>();
  people.forEach((p, i) => {
    const a = n === 2 ? (i === 0 ? 0 : Math.PI) : -Math.PI / 2 + (i * 2 * Math.PI) / n;
    pos.set(p.id, center.add(new Vector2(Math.cos(a) * ring, Math.sin(a) * ring * 0.95)));
  });

  const lines = createRefArray<Line>();
  const labels = createRefArray<Rect>();
  for (const l of links) {
    const a = pos.get(l.from), b = pos.get(l.to);
    if (!a || !b) continue;
    const color = l.kind === 'enemy' ? theme.accent : theme.text;
    view.add(<Line ref={lines} points={[a, b]} stroke={color} lineWidth={theme.line} lineCap={'round'}
      lineDash={l.kind === 'partner' ? [34, 26] : undefined} startOffset={R + 10} endOffset={R + 10} end={0} />);
    // keep the label at the midpoint unless it would touch an avatar (radius + 70) or a name (60 px);
    // then slide it along the line to the clearest spot
    const names = [...pos.values()].flatMap((v) => { const ny = v.y < center.y - 1 ? -(R + 56) : R + 56;
      return [-90, 0, 90].map((dx) => v.add(new Vector2(dx, ny))); });
    const clear = (c: Vector2) => Math.min(...[...pos.values()].map((v) => v.sub(c).magnitude - (R + 70)),
      ...names.map((nm) => nm.sub(c).magnitude - 120));
    let m = a.add(b).scale(0.5), best = clear(m);
    if (best < 0) for (const t of [0.44, 0.56, 0.38, 0.62]) {
      const c = a.add(b.sub(a).scale(t)); const d = clear(c);
      if (d > best) { best = d; m = c; }
    }
    view.add(
      <Rect ref={labels} x={m.x} y={m.y} fill={theme.panel} stroke={color} lineWidth={6} radius={44} padding={[0, 34, 10, 34]} layout scale={0}>
        <Txt {...rtl} text={ar(l.label)} fontWeight={900} fontSize={theme.minText} fill={color} />
      </Rect>,
    );
  }
  const avatars = createRefArray<Node>();
  people.forEach((p) => {
    const v = pos.get(p.id)!;
    view.add(
      <Node ref={avatars} x={v.x} y={v.y} scale={0}>
        <Circle size={R * 2} fill={'#1F2E52'} stroke={theme.accent} lineWidth={theme.line} />
        <Txt {...rtl} text={ar(p.initials)} fontWeight={900} fontSize={110} fill={theme.text} />
        <Txt {...rtl} text={ar(p.name)} fontWeight={900} fontSize={theme.minText} fill={theme.text} y={v.y < center.y - 1 ? -(R + 56) : R + 56}
          stroke={'#000'} lineWidth={8} strokeFirst />
      </Node>,
    );
  });

  if (title()) yield* title().opacity(1, 0.4);
  yield* sequence(0.18, ...avatars.map((a) => a.scale(1, 0.45, easeOutBack)));
  yield* waitFor(0.3);
  for (let i = 0; i < lines.length; i++) {
    yield* lines[i].end(1, 0.45, easeInOutCubic);
    yield* labels[i].scale(1, 0.3, easeOutBack);
    yield* waitFor(0.25);
  }
  yield* waitFor(1.5);
});
