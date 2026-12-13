import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { get, views } from './ui';
import { dispose, makePart, Part } from './geometry';
import { snapFeature } from './snap';
import { axisColors } from './lines';
import type { Metadata, Point, Snapshot } from '../model';
import { length } from '../measure';

type View = (typeof views)[number];
const directions: Record<View, Point> = {
  Isometric: [1, -1, 1],
  Front: [0, -1, 0],
  Back: [0, 1, 0],
  Right: [1, 0, 0],
  Left: [-1, 0, 0],
  Top: [0, -1e-8, 1],
  Bottom: [0, -1e-8, -1],
};
const unitStep = (target: number) => {
  const base = 10 ** Math.floor(Math.log10(target));
  return base * ([1, 2, 5, 10].find((s) => s * base >= target) ?? 10);
};

export class Viewport {
  canvas = get<HTMLCanvasElement>('canvas');
  renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 10000);
  controls: OrbitControls;
  scene = new T.Scene();
  parts: Part[] = [];
  marks = new T.Group();
  hover = new T.Group();
  private grid = new T.GridHelper(1, 10);
  private wire = false;
  private dark = true;
  private frame = 0;
  private ray = new T.Raycaster();
  private size = 100;
  private view = get<HTMLSelectElement>('views');

  constructor() {
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(1, -1, 1);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.mouseButtons.MIDDLE = T.MOUSE.PAN;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => {
      this.view.value =
        views.find(
          (v) =>
            this.camera.position
              .clone()
              .sub(this.controls.target)
              .angleTo(new T.Vector3(...directions[v])) < 0.0001,
        ) ?? 'Custom';
      this.draw();
    });
    this.view.onchange = () => this.fit(this.view.value as View);
    const key = new T.DirectionalLight(0xfff8ea, 2.1);
    key.position.set(-4, -6, 9);
    const rim = new T.DirectionalLight(0xdce9ff, 1.7);
    rim.position.set(3, 6, 6);
    const fill = new T.HemisphereLight(0xf5f9ff, 0xa0afc6, 1.45);
    fill.position.set(0, 0, 1);
    this.scene.add(key, rim, fill, this.marks, this.hover);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    new MutationObserver(() => this.theme()).observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
    });
    this.theme();
    get('fit').onclick = () => this.fit();
    get('wire').onclick = () => this.setWire(!this.wire);
    get('shaded').onclick = () => this.setWire(false);
    get('grid').onclick = () => {
      this.grid.visible = !this.grid.visible;
      get('grid').setAttribute('aria-pressed', String(this.grid.visible));
      this.draw();
    };
    get('grid').setAttribute('aria-pressed', 'true');
    this.setWire(false);
  }

  private resize() {
    const w = Math.max(this.canvas.clientWidth, 1),
      h = Math.max(this.canvas.clientHeight, 1);
    const previous = Math.min(this.camera.right * 2, this.camera.top * 2);
    this.camera.left = -w / 2;
    this.camera.right = w / 2;
    this.camera.top = h / 2;
    this.camera.bottom = -h / 2;
    this.camera.zoom *= Math.min(w, h) / previous;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.draw();
  }
  private get axisColors() {
    return this.dark ? axisColors : ['#c6354b', '#208248', '#2566c0'];
  }
  private theme() {
    this.dark = !document.body.matches('.vscode-light,.vscode-high-contrast-light');
    const colors = this.axisColors;
    get('distances')
      .querySelectorAll('b')
      .forEach((label, i) => (label.style.color = colors[i]));
    this.grid.material.color.set(this.dark ? 0x8396b0 : 0x516582);
    this.grid.material.transparent = true;
    this.grid.material.opacity = this.dark ? 0.145 : 0.16;
    this.grid.material.depthWrite = false;
    this.setWire(this.wire);
  }
  setWire(enabled: boolean) {
    this.wire = enabled;
    for (const { mesh, ink, edges } of this.parts) {
      // Keep meshes raycastable in wireframe.
      mesh.material.wireframe = enabled && !edges.length;
      mesh.material.colorWrite = !enabled || mesh.material.wireframe;
      mesh.material.depthWrite = !enabled;
      ink.material.color.set(enabled ? (this.dark ? 0xaacbfc : 0x184778) : 0x162338);
      ink.material.opacity = enabled ? 0.9 : 0.58;
    }
    get('shaded').setAttribute('aria-pressed', String(!enabled));
    get('wire').setAttribute('aria-pressed', String(enabled));
    this.draw();
  }

  load(model: Snapshot, meta: Metadata) {
    const old = this.parts;
    const next = model.bodies.map((b) => {
      const color = meta.colors[meta.definitions[b.name] ?? b.name]?.color;
      return makePart(b, /^#[a-f0-9]{6}$/i.test(color) ? color : '#86a9d2');
    });
    const hadView = old.length > 0;
    for (const part of old) dispose(part.mesh);
    this.parts = next;
    const box = new T.Box3();
    const hidden = new Set(old.filter((p) => !p.mesh.visible).map((p) => p.body.name));
    for (const part of next) {
      this.scene.add(part.mesh);
      box.expandByObject(part.mesh);
      part.mesh.visible = !hidden.has(part.body.name);
    }
    const size = Math.max(box.getSize(new T.Vector3()).length(), 0.001);
    const reset =
      !hadView ||
      size / this.size > 4 ||
      size / this.size < 0.25 ||
      this.controls.target.distanceTo(box.getCenter(new T.Vector3())) > size * 2;
    this.size = size;
    const spacing = unitStep(size / 17);
    const shown = this.grid.visible;
    dispose(this.grid);
    this.grid = new T.GridHelper(spacing * 80, 80, 0xffffff, 0xffffff);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.copy(box.getCenter(new T.Vector3()));
    this.grid.position.z = box.min.z - size * 0.002;
    this.grid.visible = shown;
    this.scene.add(this.grid);
    this.theme();
    if (reset) this.fit('Isometric');
    this.draw();
  }

  get visible() {
    return this.parts.filter((p) => p.mesh.visible);
  }
  fit(view?: View) {
    const box = new T.Box3();
    const visible = this.visible;
    if (!visible.length) return;
    for (const part of visible) box.expandByObject(part.mesh);
    const center = box.getCenter(new T.Vector3());
    const direction = view
      ? new T.Vector3(...directions[view])
      : this.camera.position.clone().sub(this.controls.target);
    this.camera.position.copy(center).addScaledVector(direction.normalize(), this.size * 3);
    this.controls.target.copy(center);
    this.camera.near = this.size * 0.0001;
    this.camera.far = this.size * 30;
    this.controls.update();
    this.camera.updateMatrixWorld();
    const local = new T.Box3(),
      point = new T.Vector3();
    for (const { body } of visible)
      for (const p of body.positions)
        local.expandByPoint(point.fromArray(p).applyMatrix4(this.camera.matrixWorldInverse));
    const { x, y } = local.getSize(point);
    const shift = local.getCenter(new T.Vector3());
    shift.z = 0;
    shift.applyQuaternion(this.camera.quaternion);
    this.camera.position.add(shift);
    this.controls.target.add(shift);
    this.camera.zoom =
      0.74 *
      Math.min(
        this.canvas.clientWidth / Math.max(x, 1e-9),
        this.canvas.clientHeight / Math.max(y, 1e-9),
      );
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  private pointerRay(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const xy = new T.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    this.ray.setFromCamera(xy, this.camera);
    return this.ray;
  }

  snap(event: PointerEvent) {
    return snapFeature(this.visible, this.pointerRay(event).ray, this.camera.zoom, event.shiftKey);
  }

  hit(event: PointerEvent) {
    const hit = this.pointerRay(event).intersectObjects(
      this.visible.map((p) => p.mesh),
      false,
    )[0];
    if (!hit) return;
    const part = this.parts.find((p) => p.mesh === hit.object)!;
    return { part, point: hit.point, face: part.body.faces[part.faceAt[hit.faceIndex!]] };
  }

  draw() {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.renderer.render(this.scene, this.camera);
        const step = unitStep(56 / this.camera.zoom);
        const scale = get('scale');
        scale.querySelector('span')!.textContent = length(step);
        scale.querySelector('div')!.style.width = step * this.camera.zoom + 'px';
        this.axes();
      });
  }

  private axes() {
    const ctx = get<HTMLCanvasElement>('axes').getContext('2d')!;
    ctx.clearRect(0, 0, 192, 192);
    ctx.font = 'bold 21px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rotation = this.camera.quaternion.clone().invert();
    const axes = this.axisColors.map((color, i) => ({
      color,
      axis: 'XYZ'[i],
      v: new T.Vector3().setComponent(i, 1).applyQuaternion(rotation),
    }));
    for (const { color, axis, v } of axes.sort((a, b) => a.v.z - b.v.z)) {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(96, 96);
      ctx.lineTo(96 + v.x * 62, 96 - v.y * 62);
      ctx.stroke();
      ctx.fillText(axis, 96 + 78 * v.x, 96 - 78 * v.y);
    }
  }
}
