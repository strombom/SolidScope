import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Vector3 } from 'three';
import type { Body, Edge, Point } from '../src/model';
import { makePart } from '../src/view/geometry';
import { snapFeature } from '../src/view/snap';

const ray = (x: number, y: number) => new Ray(new Vector3(x, y, 100), new Vector3(0, 0, -1));
function part(data: Partial<Body>) {
  return makePart(
    { name: 'Test', positions: [], vertices: [], edges: [], faces: [], ...data },
    '#ffffff',
  );
}
const start: Point = [0, 0, 0],
  end: Point = [100, 0, 20];
const segment: Edge = { curve: { type: 'line', start, end }, path: [0, 1], bounds: {} };

test('snaps in screen pixels and prefers vertices and midpoints over sliding along a line', () => {
  const parts = [part({ positions: [start, end], vertices: [{ point: start }], edges: [segment] })];
  assert.equal(snapFeature(parts, ray(5, 0), 1)?.feature, 'Vertex');
  assert.equal(snapFeature(parts, ray(5, 0), 3)?.feature, 'Edge');
  const midpoint = snapFeature(parts, ray(56, 1), 1);
  assert.equal(midpoint?.feature, 'Midpoint');
  assert.deepEqual(midpoint?.point.toArray(), [50, 0, 10]);
  const edge = snapFeature(parts, ray(25, 3), 1);
  assert.equal(edge?.exact, true);
  assert(edge && edge.point.distanceTo(new Vector3(25, 0, 5)) < 1e-8);
  assert.equal(snapFeature(parts, ray(25, 3), 3), undefined);
  assert.equal(snapFeature(parts, ray(25, 0), 1, true), undefined);
});

test('picks an open center, Shift-rim center, or a point on the circle, off the chord', () => {
  const center: Point = [0, 0, 2];
  const parts = [
    part({
      positions: [
        [20, 0, 2],
        [0, 20, 2],
      ],
      edges: [
        {
          curve: { type: 'circle', radius: 20, center, axis: [0, 0, 1], angle: Math.PI / 2 },
          path: [0, 1],
          bounds: {},
        },
      ],
    }),
  ];
  assert.deepEqual(snapFeature(parts, ray(1, 0), 2)?.point.toArray(), center);
  assert.deepEqual(snapFeature(parts, ray(10, 10), 2, true)?.point.toArray(), center);
  const rim = snapFeature(parts, ray(10, 10), 2);
  assert.equal(rim?.feature, 'Edge');
  assert.equal(rim?.exact, true);
  assert(Math.abs(rim.point.distanceTo(new Vector3(...center)) - 20) < 1e-8);
});

test('ignores seams and keeps unsupported edge snaps approximate', () => {
  const parts = [
    part({
      positions: [start, end],
      edges: [
        { ...segment, bounds: { seam: 0 } },
        { ...segment, curve: { type: 'other' } },
      ],
    }),
  ];
  const pick = snapFeature(parts, ray(50, 1), 1);
  assert.equal(pick?.feature, 'Edge');
  assert.equal(pick?.exact, false);
});

test('a front surface occludes features behind it and coincident picks favor the front', () => {
  const back = part({ vertices: [{ point: [0, 0, 0] }] });
  const cover = part({
    positions: [
      [-20, -20, 5],
      [20, -20, 5],
      [0, 20, 5],
    ],
    faces: [{ triangles: [[0, 1, 2]], surface: { type: 'plane' } }],
  });
  assert.equal(snapFeature([back, cover], ray(0, 0), 1), undefined);
  const front = part({ vertices: [{ point: [0, 0, 5] }] });
  assert.equal(snapFeature([back, front], ray(0, 0), 1)?.point.z, 5);
});
