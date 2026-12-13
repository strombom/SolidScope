import * as T from 'three';
import { bounds, diameter, edgeLength, Mode, Pick, pointMeasure, Reading, vector } from '../measure';
import { get, modes } from './ui';
import { dispose, nearestEdge, Part } from './geometry';
import type { Viewport } from './viewport';

const gold = 0xffb534;
function clear(group: T.Group) {
  while (group.children.length) dispose(group.children[0]);
}
function line(group: T.Group, points: T.Vector3[], color = gold) {
  const shape = new T.BufferGeometry().setFromPoints(points);
  const stroke = new T.Line(
    shape,
    new T.LineBasicMaterial({ color, depthTest: false, transparent: true }),
  );
  stroke.renderOrder = 10;
  group.add(stroke);
}
function marker(group: T.Group, point: T.Vector3, exact: boolean) {
  for (const [color, size] of [
    [0x142031, 11],
    [exact ? 0x43eccc : gold, 8],
  ]) {
    const dot = new T.Points(
      new T.BufferGeometry().setFromPoints([point]),
      new T.PointsMaterial({ color, size, depthTest: false, transparent: true, sizeAttenuation: false }),
    );
    dot.renderOrder = 22 - size;
    group.add(dot);
  }
}

export class Inspector {
  private mode?: Mode;
  private picks: Pick[] = [];
  private completed = false;
  private down?: [number, number];
  constructor(
    private view: Viewport,
    select: (parts: Part[]) => void,
  ) {
    for (const mode of modes) get(mode).onclick = () => this.start(mode);
    get('measure').onclick = () => this.start(this.mode ? undefined : 'Distance');
    get('close').onclick = () => this.start();
    const canvas = view.canvas;
    canvas.addEventListener('pointerdown', (event) => {
      this.down = event.button === 0 ? [event.clientX, event.clientY] : undefined;
      clear(view.hover);
      view.draw();
    });
    canvas.addEventListener('pointerup', (event) => {
      if (!this.down || Math.hypot(event.clientX - this.down[0], event.clientY - this.down[1]) > 4)
        return;
      this.down = undefined;
      if (!this.mode) {
        const part = view.hit(event)?.part;
        select(part ? [part] : []);
      } else this.pick(event, true);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!event.buttons && this.mode && this.mode !== 'Bounds') this.pick(event, false);
    });
    canvas.addEventListener('pointerleave', () => {
      clear(view.hover);
      view.draw();
    });
    window.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLSelectElement)
        return;
      const key = event.key.toLowerCase();
      if (key === 'escape')
        this.start(
          this.picks.length || (this.completed && this.mode !== 'Bounds') ? this.mode : undefined,
        );
      if (key === 'm') get('measure').click();
      if (key === 'w') get('wire').click();
      if (key === 'g') get('grid').click();
      if (key === 'f') view.fit();
    });
  }

  reset() {
    this.start(this.mode);
  }
  private start(mode?: Mode) {
    this.mode = mode;
    this.completed = false;
    this.picks = [];
    clear(this.view.marks);
    clear(this.view.hover);
    get('reading').hidden = true;
    get('tools').hidden = !mode;
    this.view.canvas.classList.toggle('measuring', !!mode && mode !== 'Bounds');
    get('measure').setAttribute('aria-pressed', String(!!mode));
    for (const m of modes) get(m).setAttribute('aria-pressed', String(mode === m));
    this.prompt();
    if (mode === 'Bounds' && this.view.visible.length) {
      const reading = bounds(this.view.visible.map((p) => p.body));
      this.view.marks.add(new T.Box3Helper(reading.box, gold));
      this.show(reading);
    }
    this.view.draw();
  }

  private show(reading: Reading) {
    this.completed = true;
    get('reading').hidden = false;
    get('value').textContent = reading.value;
    get('quality').textContent = reading.exact ? 'Exact CAD' : '≈ Mesh estimate';
    get('quality').classList.toggle('approx', !reading.exact);
    this.prompt();
  }

  private prompt() {
    const messages = {
      Bounds: 'World dimensions of visible bodies',
      Distance: (this.picks.length ? 'Pick end' : 'Pick start') + ' · Shift + rim for center',
      Angle:
        ['Pick first point', 'Pick angle vertex', 'Pick last point'][this.picks.length] +
        ' · Shift + rim for center',
      Edge: 'Pick an edge to measure its full length',
      Diameter: 'Pick a circular edge, cylinder or sphere',
    };
    get('prompt').textContent =
      this.completed && this.mode !== 'Bounds'
        ? 'Pick again to measure · Esc to clear'
        : this.mode
          ? messages[this.mode]
          : '';
  }

  private pick(event: PointerEvent, commit: boolean) {
    const mode = this.mode;
    if (!mode || mode === 'Bounds') return;
    const { hover, marks, camera } = this.view;
    clear(hover);
    this.view.draw();
    const hit = this.view.hit(event);
    if (!hit) return;
    const { part, point, face } = hit;
    const { body } = part;
    if (commit && this.completed) this.start(mode);
    const group = commit ? marks : hover;
    if (mode === 'Edge' || mode === 'Diameter') {
      const edge = nearestEdge(part, point, 10 / camera.zoom, mode === 'Diameter');
      const reading =
        mode === 'Diameter' ? diameter(edge, face.surface) : edge && edgeLength(edge, body.positions);
      if (!reading) {
        if (commit)
          get('prompt').textContent =
            mode === 'Diameter'
              ? 'No circular CAD geometry here. Pick a round rim or wall.'
              : 'Move closer to a CAD edge.';
        return;
      }
      if (edge)
        line(
          group,
          edge.path.map((i) => vector(body.positions[i])),
          commit ? gold : 0x43eccc,
        );
      else marker(group, point, true);
      if (commit) this.show(reading);
      return;
    }

    let pick: Pick = { point, exact: false };
    if (event.shiftKey) {
      const curve = nearestEdge(part, point, 12 / camera.zoom, true)?.curve;
      if (curve?.type === 'circle') pick = { point: vector(curve.center), exact: true };
      else {
        if (commit) get('prompt').textContent = 'Hold Shift and pick a circular edge.';
        return;
      }
    } else {
      let limit = 10 / camera.zoom;
      for (const corner of part.corners) {
        const distance = point.distanceTo(corner);
        if (distance < limit) {
          limit = distance;
          pick = { point: corner, exact: true };
        }
      }
    }
    marker(group, pick.point, pick.exact);
    const last = this.picks.at(-1);
    if (last && !this.completed) line(group, [last.point, pick.point]);
    if (!commit) return;
    this.picks.push(pick);
    this.prompt();
    if (this.picks.length === (mode === 'Distance' ? 2 : 3)) {
      try {
        this.show(pointMeasure(this.picks));
      } catch {
        this.start(mode);
        get('prompt').textContent = 'Choose three distinct points.';
      }
    }
  }
}
