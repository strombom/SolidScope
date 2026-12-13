import { Box3, Vector3 } from 'three';
import type { Body, Edge, Point } from './model';

export type Mode = 'Distance' | 'Edge' | 'Diameter' | 'Angle' | 'Bounds';
export type Pick = { point: Vector3; exact: boolean };
export type Reading = {
  value: string;
  exact: boolean;
  axisDistances?: { x: string; y: string; z: string };
};
export const vector = (point: Point) => new Vector3(...point);
export const format = (n: number) =>
  n !== 0 && Math.abs(n) < 0.0001 ? n.toExponential(3) : Number(n.toFixed(4)).toString();
export const length = (n: number) => format(n) + ' mm';

// Ignore roundoff between nominally aligned CAD points and ray intersections.
export const axisTolerance = 1e-9;

export function pointMeasure(picks: Pick[]): Reading {
  const [a, b, c] = picks.map((p) => p.point);
  const exact = picks.every((p) => p.exact);
  if (!c) {
    const component = (delta: number) => length(Math.abs(delta) < axisTolerance ? 0 : Math.abs(delta));
    return {
      value: length(a.distanceTo(b)),
      exact,
      axisDistances: { x: component(b.x - a.x), y: component(b.y - a.y), z: component(b.z - a.z) },
    };
  }
  const u = a.clone().sub(b),
    v = c.clone().sub(b);
  if (!u.lengthSq() || !v.lengthSq()) throw new Error('Choose three distinct points.');
  return { value: format((u.angleTo(v) * 180) / Math.PI) + '°', exact };
}

export function edgeLength(edge: Edge, positions: Point[]): Reading {
  const curve = edge.curve;
  if (curve.type === 'line')
    return { value: length(vector(curve.start).distanceTo(vector(curve.end))), exact: true };
  if (curve.type === 'circle')
    return { value: length(Math.abs(curve.angle) * curve.radius), exact: true };
  let sum = 0;
  for (let i = 1; i < edge.path.length; i++)
    sum += vector(positions[edge.path[i - 1]]).distanceTo(vector(positions[edge.path[i]]));
  return { value: length(sum), exact: false };
}

export function diameter(edge?: Edge, surface?: Body['faces'][number]['surface']): Reading | undefined {
  const radius =
    edge?.curve.type === 'circle'
      ? edge.curve.radius
      : surface?.type === 'cylinder' || surface?.type === 'sphere'
        ? surface.radius
        : undefined;
  if (radius !== undefined && radius > 0) return { value: 'Ø ' + length(radius * 2), exact: true };
}

export function bounds(bodies: Body[]) {
  const box = new Box3();
  const temp = new Vector3();
  let exact = true;
  for (const body of bodies) {
    // All extrema of a bounded polyhedron occur at its CAD corners.
    const polyhedron =
      body.vertices.length > 0 &&
      body.edges.length > 0 &&
      body.faces.every((f) => f.surface.type === 'plane') &&
      body.edges.every((e) => e.curve.type === 'line');
    if (polyhedron) for (const vertex of body.vertices) box.expandByPoint(temp.fromArray(vertex.point));
    else {
      exact = false;
      for (const point of body.positions) box.expandByPoint(temp.fromArray(point));
    }
  }
  const { x, y, z } = box.getSize(temp);
  return { box, exact, value: `X ${format(x)}   Y ${format(y)}   Z ${format(z)} mm` };
}
