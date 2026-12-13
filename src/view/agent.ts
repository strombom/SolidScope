import type { Action } from '../mcp';
import { groupPath, Metadata } from '../model';
import { bounds, diameter, edgeLength, pointMeasure, vector } from '../measure';
import type { Viewport } from './viewport';
import type { Tree } from './tree';
import { get } from './ui';

function at<T>(values: T[], index?: number) {
  if (index === undefined || !values[index])
    throw new Error('Missing or invalid feature index. List features again.');
  return values[index];
}

export function interact(view: Viewport, tree: Tree, meta: Metadata, action: Action) {
  const find = (name?: string) => {
    const part = view.parts.find((p) => p.body.name === name);
    if (!part) throw new Error('Unknown body. Call model to see available names.');
    return part;
  };
  const extent = (name?: string) => {
    const parts = name ? [find(name)] : view.visible;
    if (!parts.length) throw new Error('No visible bodies. Restore visibility first.');
    const { value, exact, box } = bounds(parts.map((p) => p.body));
    return { value, exact, minMm: box.min.toArray(), maxMm: box.max.toArray() };
  };
  const state = () => ({
    camera: get<HTMLSelectElement>('views').value,
    style: get('wire').getAttribute('aria-pressed') === 'true' ? 'wireframe' : 'shaded',
    visibleBounds: view.visible.length ? extent() : null,
    measurement: get('reading').hidden
      ? null
      : { value: get('value').textContent, quality: get('quality').textContent },
    bodies: view.parts.map((p) => ({
      name: p.body.name,
      path: groupPath(p.body.name, meta),
      visible: p.mesh.visible,
      selected: tree.isSelected(p),
    })),
  });
  switch (action.tool) {
    case 'model':
      return state();
    case 'features': {
      const { body, offset = 0 } = action.args;
      const part = find(body);
      const vertices = part.body.vertices,
        edges = part.edges,
        faces = part.body.faces;
      const end = offset + 50;
      return {
        body,
        offset,
        next: end < Math.max(vertices.length, edges.length, faces.length) ? end : null,
        vertices: vertices.slice(offset, end).map((v, i) => ({ index: i + offset, pointMm: v.point })),
        edges: edges
          .slice(offset, end)
          .map((e, i) => ({
            index: i + offset,
            curve: { ...e.curve },
            length: edgeLength(e, part.body.positions),
          })),
        roundFaces: faces.slice(offset, end).flatMap((f, i) => {
          const reading = diameter(undefined, f.surface);
          return reading ? [{ index: i + offset, type: f.surface.type, diameter: reading }] : [];
        }),
      };
    }
    case 'measure': {
      const { kind, body, points, edge, face } = action.args;
      if (kind === 'bounds') return extent(body);
      if (kind === 'distance' || kind === 'angle') {
        if (!points || points.length !== (kind === 'angle' ? 3 : 2))
          throw new Error('Distance needs two points and angle needs three.');
        return pointMeasure(
          points.map((p) => {
            const part = find(p.body);
            if (p.kind === 'vertex')
              return { point: vector(at(part.body.vertices, p.index).point), exact: true };
            const curve = at(part.edges, p.index).curve;
            if (curve.type !== 'circle') throw new Error('Choose a circular edge for its center.');
            return { point: vector(curve.center), exact: true };
          }),
        );
      }
      const part = find(body);
      if (kind === 'edge') return edgeLength(at(part.edges, edge), part.body.positions);
      const reading =
        face === undefined
          ? diameter(at(part.edges, edge))
          : diameter(undefined, at(part.body.faces, face).surface);
      if (!reading) throw new Error('This feature has no analytic diameter.');
      return reading;
    }
    case 'view': {
      const { camera, style, fit } = action.args;
      if (camera || fit) view.fit(camera);
      if (style) view.setWire(style === 'wireframe');
      return state();
    }
    case 'visibility': {
      const { action: change, bodies } = action.args;
      if (change !== 'restore' && !bodies?.length) throw new Error('Specify at least one body.');
      const parts = change === 'restore' ? view.parts : bodies!.map(find);
      if (change === 'select') tree.select(parts);
      else if (change === 'isolate') tree.isolate(parts);
      else {
        tree.visibility(parts, change !== 'hide');
        if (change === 'restore') view.fit();
      }
      return state();
    }
    case 'image': {
      const { canvas, scene, camera, renderer } = view;
      const thumb = document.createElement('canvas');
      const scale = Math.min(1, 1024 / Math.max(canvas.width, canvas.height));
      thumb.width = Math.max(1, Math.round(canvas.width * scale));
      thumb.height = Math.max(1, Math.round(canvas.height * scale));
      const ctx = thumb.getContext('2d')!;
      ctx.fillStyle = getComputedStyle(document.body).backgroundColor;
      ctx.fillRect(0, 0, thumb.width, thumb.height);
      renderer.render(scene, camera);
      ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
      return thumb.toDataURL('image/png').split(',')[1];
    }
  }
}
