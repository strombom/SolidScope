import * as T from 'three';
import { bounds, diameter, edgeLength, Mode, Pick, pointMeasure, Reading, vector } from '../measure';
import { get, modes } from './ui';
import { dispose, nearestEdge, Part } from './geometry';
import type { Viewport } from './viewport';
import { boundsLines, distanceLines, gold, line, outline } from './lines';

function clear(group: T.Group) {
  while (group.children.length) dispose(group.children[0]);
}
function marker(group: T.Group, point: T.Vector3, exact: boolean) {
  for (const [color, size] of [
    [outline, 11],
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
  private reading?: Reading;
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
      this.prompt();
      clear(view.hover);
      view.draw();
    });
    window.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLSelectElement)
        return;
      const key = event.key.toLowerCase();
      if (key === 'escape')
        this.start(
          this.picks.length || (this.reading && this.mode !== 'Bounds') ? this.mode : undefined,
        );
      if (key === 'm') get('measure').click();
      if (key === 'w') get('wire').click();
      if (key === 'g') get('grid').click();
      if (key === 'f') view.fit();
    });
  }

  get measurement() {
    if (!this.reading) return null;
    const { value, axisDistances } = this.reading;
    return { value, quality: get('quality').textContent, axisDistances };
  }

  reset() {
    this.start(this.mode);
  }
  private start(mode?: Mode) {
    this.mode = mode;
    this.reading = undefined;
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
      boundsLines(this.view.marks, reading.box);
      this.show(reading);
    }
    this.view.draw();
  }

  private show(reading: Reading) {
    this.reading = reading;
    get('reading').hidden = false;
    get('value').textContent = reading.value;
    const axes = reading.axisDistances;
    get('distances').hidden = !axes;
    if (axes) {
      get('distanceX').textContent = axes.x;
      get('distanceY').textContent = axes.y;
      get('distanceZ').textContent = axes.z;
    }
    get('quality').textContent = reading.exact ? 'Exact CAD' : '≈ Mesh estimate';
    get('quality').classList.toggle('approx', !reading.exact);
    this.prompt();
  }

  private prompt(feature?: string) {
    const hint = feature ?? 'Shift + rim for center';
    const messages = {
      Bounds: 'World dimensions of visible bodies',
      Distance: (this.picks.length ? 'Pick end' : 'Pick start') + ' · ' + hint,
      Angle:
        ['Pick first point', 'Pick angle vertex', 'Pick last point'][this.picks.length] + ' · ' + hint,
      Edge: 'Pick an edge to measure its full length',
      Diameter: 'Pick a circular edge, cylinder or sphere',
    };
    get('prompt').textContent =
      this.reading && this.mode !== 'Bounds'
        ? 'Pick again to measure · ' + (feature ?? 'Esc to clear')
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
    const group = commit ? marks : hover;
    if (mode === 'Edge' || mode === 'Diameter') {
      const hit = this.view.hit(event);
      if (!hit) return;
      const { part, point, face } = hit;
      const { body } = part;
      if (commit && this.reading) this.start(mode);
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

    const snap = this.view.snap(event);
    const point = snap?.point ?? (event.shiftKey ? undefined : this.view.hit(event)?.point);
    if (!point) {
      if (event.shiftKey) get('prompt').textContent = 'Hold Shift and pick a circular edge.';
      else this.prompt();
      return;
    }
    if (commit && this.reading) this.start(mode);
    const pick: Pick = { point, exact: snap?.exact ?? false };
    if (!commit) {
      this.prompt(snap?.feature ?? 'Surface');
      if (snap?.edge)
        line(
          hover,
          snap.edge.path.map((i) => vector(snap.part.body.positions[i])),
          pick.exact ? 0x43eccc : gold,
        );
    }
    marker(group, pick.point, pick.exact);
    const last = this.picks.at(-1);
    if (last && !this.reading) {
      if (mode === 'Distance') distanceLines(group, last.point, pick.point);
      else line(group, [last.point, pick.point]);
    }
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
