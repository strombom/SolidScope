export type Point = [number, number, number];
export type Curve =
  | { type: 'line'; start: Point; end: Point }
  | { type: 'circle'; center: Point; axis: Point; radius: number; angle: number }
  | { type: 'other' };
export interface Edge {
  path: number[];
  curve: Curve;
  bounds: { seam?: number };
}
export interface Body {
  name: string;
  positions: Point[];
  faces: { triangles: Point[]; surface: { type: string; radius?: number } }[];
  edges: Edge[];
  vertices: { point: Point }[];
}
export interface Snapshot {
  schema: number;
  unit: string;
  bodies: Body[];
}
export interface Component {
  id: number;
  name: string;
  parent: number | null;
  bodies: string[];
  children: { name: string; component: number }[];
}
export interface Metadata {
  components: Component[];
  colors: Record<string, { color: string }>;
  definitions: Record<string, string>;
  linked: number[];
}
export interface Preview {
  bytes: Uint8Array;
  meta: Metadata;
  warnings: string[];
}

// SolidCraft appends the occurrence path to copies after the first placement.
export function groupPath(name: string, meta: Metadata) {
  const definition = meta.definitions[name] ?? name;
  // CLI 0.63 uses parentheses, the snapshot specification uses brackets.
  if (name.startsWith(definition + ' (') || name.startsWith(definition + ' [')) {
    return name.slice(definition.length + 2, -1).split('/');
  }
  const path: string[] = [];
  let group = meta.components.find((c) => c.bodies.includes(definition));
  const seen = new Set<number>();
  while (group && group.parent !== null && !seen.has(group.id)) {
    seen.add(group.id);
    path.unshift(group.name);
    const parent = group.parent;
    group = meta.components.find((c) => c.id === parent);
  }
  return path;
}

export function decode(bytes: Uint8Array): Snapshot {
  const model: Snapshot = JSON.parse(new TextDecoder().decode(bytes));
  if (model.schema !== 1 || model.unit !== 'mm' || !Array.isArray(model.bodies))
    throw new Error('Unsupported exchange snapshot. Use SolidCraft CLI 0.63.0 with schema 1.');
  if (!model.bodies.some((b) => b.faces.some((f) => f.triangles.length)))
    throw new Error(
      'No 3D geometry in this design. Check the timeline and assembly links in SolidCraft.',
    );
  return model;
}
