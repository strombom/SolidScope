import * as T from 'three';
import { vector } from '../measure';
import type { Edge } from '../model';
import type { Part } from './geometry';

type Candidate = {
  part: Part;
  edge?: Edge;
  feature: 'Vertex' | 'Midpoint' | 'Center' | 'Edge';
  target: T.Vector3;
  pixels: number;
  depth: number;
};

// Prefer discrete features, then the closest screen position and frontmost depth.
function compare(a: Candidate, b: Candidate) {
  return (
    Number(a.feature === 'Edge') - Number(b.feature === 'Edge') ||
    Math.round(a.pixels * 100) - Math.round(b.pixels * 100) ||
    a.depth - b.depth
  );
}

// With an orthographic camera, distance to the pointer ray scales directly to CSS pixels.
export function snapFeature(parts: Part[], ray: T.Ray, zoom: number, centerOnly = false) {
  const candidates: Candidate[] = [];
  function offer(part: Part, target: T.Vector3, feature: Candidate['feature'], edge?: Edge) {
    const pixels = Math.sqrt(ray.distanceSqToPoint(target)) * zoom;
    if (pixels > (centerOnly ? 12 : feature === 'Edge' ? 7 : 10)) return;
    const depth = target.dot(ray.direction) - ray.origin.dot(ray.direction);
    if (depth <= 0) return;
    const candidate = { part, edge, feature, target, pixels, depth };
    // Only probe the nearest segment of each tessellated curve.
    const last = candidates.at(-1);
    if (feature === 'Edge' && last?.feature === 'Edge' && last.edge === edge) {
      if (compare(candidate, last) >= 0) return;
      candidates.pop();
    }
    candidates.push({ ...candidate, target: target.clone() });
  }

  const a = new T.Vector3(),
    b = new T.Vector3(),
    closest = new T.Vector3();
  for (const part of parts) {
    if (!centerOnly) for (const corner of part.corners) offer(part, corner, 'Vertex');
    for (const edge of part.edges) {
      const { curve, path } = edge;
      if (centerOnly && curve.type !== 'circle') continue;
      if (curve.type === 'line') {
        a.fromArray(curve.start);
        b.fromArray(curve.end);
        offer(part, closest.lerpVectors(a, b, 0.5), 'Midpoint', edge);
        ray.distanceSqToSegment(a, b, undefined, closest);
        offer(part, closest, 'Edge', edge);
        continue;
      }
      if (!centerOnly && curve.type === 'circle') offer(part, a.fromArray(curve.center), 'Center', edge);
      a.fromArray(part.body.positions[path[0]]);
      for (let i = 1; i < path.length; i++) {
        b.fromArray(part.body.positions[path[i]]);
        ray.distanceSqToSegment(a, b, undefined, closest);
        offer(part, closest, 'Edge', edge);
        a.copy(b);
      }
    }
  }

  const probe = new T.Raycaster();
  probe.ray.direction.copy(ray.direction);
  for (const { part, edge, target, feature, depth } of candidates.sort(compare)) {
    // Check visibility at the feature, even when the pointer is over empty space.
    // Leave a small tolerance for the mesh's Float32 coordinates.
    probe.ray.origin.copy(target).addScaledVector(ray.direction, -depth);
    probe.far = depth * (1 - 1e-6);
    if (parts.some((p) => probe.intersectObject(p.mesh, false).length)) continue;

    const curve = edge?.curve;
    if (curve?.type === 'circle') {
      const center = vector(curve.center);
      if (centerOnly || feature === 'Center')
        return { point: center, exact: true, feature: 'Center', part, edge };
      // The visible rim is a polyline. Lift its chord point onto the analytic circle.
      const radial = target.clone().sub(center).projectOnPlane(vector(curve.axis));
      if (!radial.lengthSq()) continue;
      target.copy(center).add(radial.setLength(curve.radius));
    }
    return { point: target, exact: curve?.type !== 'other', feature, part, edge };
  }
}
