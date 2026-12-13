import * as T from 'three';
import { axisTolerance } from '../measure';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';

export const gold = 0xffb534;
export const outline = 0x101925;
export const axisColors = ['#fa7979', '#7fd490', '#69a8ff'];

// Wide lines use CSS pixels, independent of zoom and display pixel ratio.
function stroke(
  group: T.Group,
  geometry: LineSegmentsGeometry,
  color: T.ColorRepresentation,
  width: number,
  order: number,
  depthTest = false,
) {
  const material = new LineMaterial({
    color,
    linewidth: width,
    depthTest,
    depthWrite: false,
    transparent: true,
  });
  const mesh = new LineSegments2(geometry, material);
  mesh.renderOrder = order;
  group.add(mesh);
}

export function line(group: T.Group, points: T.Vector3[], color = gold) {
  const geometry = new LineGeometry().setFromPoints(points);
  stroke(group, geometry, outline, 5, 6);
  stroke(group, geometry, color, 2.5, 7);
}

export function distanceLines(group: T.Group, start: T.Vector3, end: T.Vector3) {
  // Draw all outlines first. The wider axis color stays visible alongside
  // the yellow total when both lines project onto the same screen pixels.
  if (start.distanceTo(end) < axisTolerance) return;
  let previous = start;
  for (const [axis, color] of axisColors.entries()) {
    const next = previous.clone().setComponent(axis, end.getComponent(axis));
    if (previous.distanceTo(next) >= axisTolerance) {
      const geometry = new LineGeometry().setFromPoints([previous, next]);
      stroke(group, geometry, outline, 7, 8);
      stroke(group, geometry, color, 4.5, 9);
    }
    previous = next;
  }
  const total = new LineGeometry().setFromPoints([start, end]);
  stroke(group, total, outline, 5, 8);
  stroke(group, total, gold, 2.5, 10);
}

export function boundsLines(group: T.Group, box: T.Box3) {
  const size = box.getSize(new T.Vector3());
  const center = box.getCenter(new T.Vector3());
  const edges = new T.EdgesGeometry(new T.BoxGeometry())
    .scale(...size.toArray())
    .translate(...center.toArray());
  const geometry = new LineSegmentsGeometry().fromEdgesGeometry(edges);
  stroke(group, geometry, outline, 4, 6, true);
  stroke(group, geometry, gold, 2, 7, true);
}
