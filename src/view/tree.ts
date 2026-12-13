import { groupPath, Metadata } from '../model';
import { get, icon, Icon } from './ui';
import type { Part } from './geometry';
import type { Viewport } from './viewport';

type Node = { label: string; parts: Part[]; children: Map<string, Node>; glyph: Icon };
function node(label: string, glyph: Icon): Node {
  return { label, glyph, parts: [], children: new Map() };
}
function control(label: string, glyph: Icon, action: () => void) {
  const button = document.createElement('button');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = icon(glyph);
  button.onclick = action;
  return button;
}

export class Tree {
  private selected: Part[] = [];
  private rows: (() => void)[] = [];
  constructor(
    private view: Viewport,
    private changed: () => void,
  ) {
    get('restore').onclick = get('all').onclick = () => {
      this.visibility(view.parts, true);
      view.fit();
    };
    const toggle = get('treeToggle');
    const panel = document.querySelector('aside')!;
    panel.hidden = window.innerWidth <= 560;
    toggle.setAttribute('aria-pressed', String(!panel.hidden));
    toggle.onclick = () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-pressed', String(!panel.hidden));
    };
  }
  load(file: string, meta: Metadata) {
    const root = node(file, 'branch');
    root.parts = this.view.parts;
    for (const part of root.parts) {
      let parent = root;
      for (const name of groupPath(part.body.name, meta)) {
        const linked = meta.components.some((c) => c.name === name && meta.linked.includes(c.id));
        const key = 'group:' + name;
        if (!parent.children.has(key)) parent.children.set(key, node(name, linked ? 'link' : 'branch'));
        parent = parent.children.get(key)!;
        parent.parts.push(part);
      }
      const leaf = node(meta.definitions[part.body.name] ?? part.body.name, 'cube');
      leaf.parts = [part];
      parent.children.set('body:' + part.body.name, leaf);
    }
    this.rows = [];
    this.selected = [];
    get('tree').replaceChildren(this.render(root, 0));
    const links = get('links');
    links.innerHTML = meta.linked.length ? icon('link') + meta.linked.length + ' linked' : '';
    this.update();
  }
  private render(item: Node, depth: number): HTMLElement {
    const { parts, label, children } = item;
    const branch = document.createElement('div');
    const row = document.createElement('div');
    row.className = depth ? 'row' : 'row root';
    row.style.paddingLeft = 7 + depth * 13 + 'px';
    const list = document.createElement('div');
    if (children.size) {
      const expand = control('Toggle ' + label, 'arrow', () => {
        list.hidden = !list.hidden;
        expand.setAttribute('aria-expanded', String(!list.hidden));
      });
      expand.className = 'expand';
      expand.setAttribute('aria-expanded', 'true');
      row.append(expand);
    } else row.style.paddingLeft = 28 + depth * 13 + 'px';
    const name = control(label, item.glyph, () => this.select(parts));
    name.className = 'name';
    const text = document.createElement('span');
    text.textContent = depth ? label : label.replace(/\.sc(prt|asm)?$/i, '');
    name.append(text);
    if (!children.size) name.querySelector('svg')!.style.color = parts[0].color;
    const isolate = control('Isolate ' + label, 'isolate', () => {
      this.isolate(parts);
    });
    isolate.className = 'isolate';
    const eye = control('Hide ' + label, 'eye', () =>
      this.visibility(parts, !parts.every((p) => p.mesh.visible)),
    );
    row.append(name);
    if (depth) row.append(isolate);
    row.append(eye);
    this.rows.push(() => {
      row.classList.toggle(
        'selected',
        parts === this.selected || (!children.size && this.selected.includes(parts[0])),
      );
      const visible = parts.every((p) => p.mesh.visible);
      row.classList.toggle('off', !parts.some((p) => p.mesh.visible));
      eye.title = (visible ? 'Hide ' : 'Show ') + label;
      eye.setAttribute('aria-label', eye.title);
      eye.innerHTML = icon(visible ? 'eye' : 'hidden');
    });
    for (const child of children.values()) list.append(this.render(child, depth + 1));
    branch.append(row, list);
    return branch;
  }
  isSelected(part: Part) {
    return this.selected.includes(part);
  }
  isolate(parts: Part[]) {
    const keep = new Set(parts);
    for (const p of this.view.parts) p.mesh.visible = keep.has(p);
    this.select([]);
    this.changed();
    this.view.fit();
  }
  visibility(parts: Part[], visible: boolean) {
    for (const part of parts) part.mesh.visible = visible;
    this.select([]);
    this.changed();
  }
  select(parts: Part[]) {
    for (const part of this.selected) part.mesh.material.emissive.set(0);
    this.selected = parts;
    for (const part of parts) part.mesh.material.emissive.set(0x17426a);
    this.update();
  }
  private update() {
    this.rows.forEach((update) => update());
    const count = this.view.visible.length,
      total = this.view.parts.length;
    get('counts').textContent =
      (count === total ? '' : count + ' of ') + total + (total === 1 ? ' body' : ' bodies');
    get('nothing').hidden = count > 0;
    this.view.draw();
  }
}
