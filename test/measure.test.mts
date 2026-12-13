import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { bounds, diameter, edgeLength, pointMeasure } from '../src/measure';
import { Body, decode, Edge, groupPath, Metadata, Point } from '../src/model';
import { executable } from '../src/cli';

const a: Point = [0, 0, 0],
  b: Point = [3, 4, 0];
const segment: Edge = { curve: { type: 'line', start: a, end: b }, path: [0, 1], bounds: {} };
const arc: Edge = {
  curve: { type: 'circle', center: a, radius: 5, axis: [0, 0, 1], angle: Math.PI },
  path: [0, 1],
  bounds: {},
};

test('line and arc lengths use analytic geometry independent of tessellation', () => {
  assert.deepEqual(edgeLength(segment, []), { value: '5 mm', exact: true });
  assert.deepEqual(edgeLength(arc, []), { value: '15.708 mm', exact: true });
  assert.deepEqual(diameter(arc), { value: 'Ø 10 mm', exact: true });
  assert.deepEqual(diameter(undefined, { type: 'cylinder', radius: 8 }), {
    value: 'Ø 16 mm',
    exact: true,
  });
  assert.equal(diameter(segment), undefined);
});

test('unsupported curves are measured as polylines', () => {
  assert.deepEqual(
    edgeLength({ ...segment, path: [0, 1, 2], curve: { type: 'other' } }, [a, b, [3, 4, 2]]),
    { value: '7 mm', exact: false },
  );
});

test('mixed picks lose exactness and angles use the middle point', () => {
  const x = { point: new Vector3(3, 0, 0), exact: true },
    y = { point: new Vector3(0, 4, 0), exact: true };
  const origin = { point: new Vector3(), exact: true };
  assert.deepEqual(pointMeasure([x, y]), {
    value: '5 mm',
    exact: true,
    axisDistances: { x: '3 mm', y: '4 mm', z: '0 mm' },
  });
  assert.deepEqual(pointMeasure([x, origin, y]), { value: '90°', exact: true });
  assert.deepEqual(pointMeasure([x, { ...origin, exact: false }, y]), { value: '90°', exact: false });
  assert.throws(() => pointMeasure([x, x, y]));
});

test('distance shows absolute world-axis lengths in either pick order', () => {
  const start = { point: new Vector3(-2, 1, 5), exact: true },
    end = { point: new Vector3(1, -3, -7), exact: false };
  const expected = {
    value: '13 mm',
    exact: false,
    axisDistances: { x: '3 mm', y: '4 mm', z: '12 mm' },
  };
  assert.deepEqual(pointMeasure([start, end]), expected);
  assert.deepEqual(pointMeasure([end, start]), expected);
});

test('bounds distinguish CAD polyhedra from curved meshes', () => {
  const body: Body = {
    name: 'Plate',
    positions: [a, b],
    vertices: [{ point: a }, { point: b }],
    edges: [segment],
    faces: [{ surface: { type: 'plane' }, triangles: [] }],
  };
  assert.equal(bounds([body]).exact, true);
  const reading = bounds([body, { ...body, edges: [arc], positions: [[0, 0, 10]] }]);
  assert.equal(reading.exact, false);
  assert.equal(reading.value, 'X 3   Y 4   Z 10 mm');
});

test('nested components and copies remain separate', () => {
  const meta: Metadata = {
    linked: [],
    colors: {},
    definitions: { 'Bolt [Mount:2]': 'Bolt' },
    components: [
      { id: 0, name: 'Root', parent: null, bodies: [], children: [] },
      { id: 1, name: 'Mount', parent: 0, bodies: [], children: [] },
      { id: 2, name: 'Hardware', parent: 1, bodies: ['Bolt'], children: [] },
    ],
  };
  assert.deepEqual(groupPath('Bolt', meta), ['Mount', 'Hardware']);
  assert.deepEqual(groupPath('Bolt [Mount:2]', meta), ['Mount:2']);
});

test('rejects unknown schemas, unsupported units, empty drawings and relative executables', async () => {
  const encode = (schema: number, unit: string) =>
    new TextEncoder().encode(JSON.stringify({ schema, unit, bodies: [] }));
  assert.throws(() => decode(encode(2, 'mm')), /schema/);
  assert.throws(() => decode(encode(1, 'in')), /schema/);
  assert.throws(() => decode(encode(1, 'mm')), /No 3D geometry/);
  await assert.rejects(executable('cli', './some-file'), /absolute/);
});
