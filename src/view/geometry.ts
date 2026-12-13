import * as T from 'three';
import type { Body, Edge } from '../model';
import { vector } from '../measure';

// Share vertices within a face for smooth lighting, split them at CAD boundaries.
export function makePart(body: Body, color: string) {
  const points: number[] = [],
    indices: number[] = [],
    faceAt: number[] = [],
    strokes: number[] = [];
  for (const [i, face] of body.faces.entries()) {
    const ids = new Map<number, number>();
    for (const triangle of face.triangles) {
      faceAt.push(i);
      for (const index of triangle) {
        let local = ids.get(index);
        if (local === undefined) {
          local = points.length / 3;
          points.push(...body.positions[index]);
          ids.set(index, local);
        }
        indices.push(local);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshPhongMaterial({
      color,
      side: T.DoubleSide,
      shininess: 42,
      specular: 0x303743,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  const edges = body.edges.filter((e) => e.bounds?.seam === undefined && e.path.length >= 2);
  for (const edge of edges)
    for (let i = 1; i < edge.path.length; i++) {
      strokes.push(...body.positions[edge.path[i - 1]], ...body.positions[edge.path[i]]);
    }
  const lines = new T.BufferGeometry();
  lines.setAttribute('position', new T.Float32BufferAttribute(strokes, 3));
  const ink = new T.LineSegments(
    lines,
    new T.LineBasicMaterial({ transparent: true, opacity: 0.63, color: 0x132235 }),
  );
  mesh.add(ink);
  const corners = body.vertices.map((v) => vector(v.point));
  return { mesh, ink, body, faceAt, edges, corners, color };
}
export type Part = ReturnType<typeof makePart>;

export function dispose(root: T.Object3D) {
  root.traverse((node) => {
    if (node instanceof T.Mesh || node instanceof T.Line || node instanceof T.Points) {
      node.geometry.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) material.dispose();
    }
  });
  root.removeFromParent();
}

export function nearestEdge(part: Part, point: T.Vector3, limit: number, circularOnly = false) {
  let nearest: Edge | undefined;
  const segment = new T.Line3(),
    nearestPoint = new T.Vector3();
  for (const edge of part.edges) {
    if (circularOnly && edge.curve.type !== 'circle') continue;
    segment.start.fromArray(part.body.positions[edge.path[0]]);
    for (let i = 1; i < edge.path.length; i++) {
      segment.end.fromArray(part.body.positions[edge.path[i]]);
      segment.closestPointToPoint(point, true, nearestPoint);
      const distance = point.distanceTo(nearestPoint);
      if (distance < limit) {
        limit = distance;
        nearest = edge;
      }
      segment.start.copy(segment.end);
    }
  }
  return nearest;
}
