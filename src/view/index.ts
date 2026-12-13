import { interact } from './agent';
import { decode, Metadata } from '../model';
import { Inspector } from './inspect';
import { Tree } from './tree';
import { get, mount, notice } from './ui';
import { Viewport } from './viewport';

declare function acquireVsCodeApi(): {
  postMessage(message: { type: string; id?: string; result?: unknown; error?: string }): void;
};
const api = acquireVsCodeApi();
mount();
for (const [id, type] of Object.entries({ open: 'open', retry: 'refresh', settings: 'settings' }))
  get(id).onclick = () => api.postMessage({ type });
function start() {
  const view = new Viewport();
  const tree = new Tree(view, () => inspector.reset());
  const inspector = new Inspector(view, (parts) => tree.select(parts));
  let file = '';
  let loaded: { meta: Metadata; warnings: string[] } | undefined;
  window.addEventListener('message', ({ data }) => {
    if (data?.type === 'agent') {
      try {
        if (!loaded) throw new Error('Preview unavailable or refreshing. Wait for a successful load.');
        const value = interact(view, tree, inspector, loaded.meta, data.action);
        const result =
          data.action.tool === 'image' ? value : { file, warnings: loaded.warnings, result: value };
        api.postMessage({ type: 'agentResult', id: data.id, result });
      } catch (error) {
        api.postMessage({ type: 'agentResult', id: data.id, error: String(error) });
      }
    }
    if (data?.type === 'loading') {
      loaded = undefined;
      file = data.file;
      notice('Reading ' + file + '…');
    }
    if (data?.type === 'error')
      notice(
        view.parts.length ? 'Refresh failed · Previous preview shown' : 'Unable to preview ' + file,
        data.message,
        true,
      );
    if (data?.type === 'model') {
      try {
        view.load(decode(data.bytes), data.meta);
        tree.load(file, data.meta);
        inspector.reset();
        loaded = { meta: data.meta, warnings: data.warnings };
        notice();
        get('links').title = '';
        if (data.warnings.length) {
          const links = get('links');
          links.textContent = '⚠ ' + data.warnings.join(' ');
          links.title = data.warnings.join('\n');
        }
      } catch (error) {
        notice('Could not display ' + file, String(error), true);
      }
    }
  });
  api.postMessage({ type: 'ready' });
}
try {
  start();
} catch (error) {
  notice(
    'WebGL 2 unavailable',
    'Enable hardware acceleration in VS Code and reopen this editor. ' + String(error),
    true,
  );
  get('retry').onclick = () => location.reload();
}
