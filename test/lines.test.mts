import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { axisColors, distanceLines, gold, outline } from '../src/view/lines';

function strokes(start: Vector3, end: Vector3) {
  const group = new Group();
  distanceLines(group, start, end);
  return group.children.filter((child) => child instanceof LineSegments2);
}

test('axis segments connect the picks in world XYZ order with a direct yellow total', () => {
  const lines = strokes(new Vector3(7, -1, 0), new Vector3(-2, 4, -5));
  const colors = lines.filter((line) => line.material.color.getHex() !== outline);
  assert.deepEqual(
    colors.map(({ geometry, material }) => [
      material.color.getHexString(),
      new Vector3().fromBufferAttribute(geometry.attributes.instanceStart, 0).toArray(),
      new Vector3().fromBufferAttribute(geometry.attributes.instanceEnd, 0).toArray(),
    ]),
    [
      [axisColors[0].slice(1), [7, -1, 0], [-2, -1, 0]],
      [axisColors[1].slice(1), [-2, -1, 0], [-2, 4, 0]],
      [axisColors[2].slice(1), [-2, 4, 0], [-2, 4, -5]],
      [gold.toString(16), [7, -1, 0], [-2, 4, -5]],
    ],
  );
  for (const line of colors) {
    const border = lines.find((other) => other !== line && other.geometry === line.geometry);
    assert(border && border.material.color.getHex() === outline);
    assert(border.material.linewidth > line.material.linewidth);
    assert(border.renderOrder < line.renderOrder);
  }
});

test('aligned picks keep the axis visible beneath the total and omit zero-length segments', () => {
  const start = new Vector3();
  const lines = strokes(start, new Vector3(0, 12, 1e-13));
  const colors = lines.filter((line) => line.material.color.getHex() !== outline);
  assert.equal(colors.length, 2);
  const [axis, total] = colors;
  assert.equal(axis.material.color.getHexString(), axisColors[1].slice(1));
  assert.equal(total.material.color.getHex(), gold);
  assert(axis.material.linewidth > total.material.linewidth);
  assert(axis.renderOrder < total.renderOrder);
  assert.equal(strokes(start, start).length, 0);
});
