import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { programPath, temporaryRoot } from '../src/wsl';
import { extract } from '../src/cli';
import { decode, groupPath } from '../src/model';
import { bounds, diameter } from '../src/measure';

const cli = process.env.SOLIDCRAFT_CLI;
const integration = { skip: !cli && 'Set SOLIDCRAFT_CLI to the absolute path of solidcraft-cli' };
const assembly = 'Pillow block.scasm';
const read = (path: string, watch: (files: string[]) => void = () => {}) =>
  extract(cli!, path, new AbortController().signal, watch);
const hash = async (file: string) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');

test('CLI reads all three native containers and exports real topology', integration, async () => {
  for (const [name, count] of [
    ['Bearing.scprt', 3],
    ['Housing.sc', 1],
    [assembly, 4],
  ] as const) {
    const file = resolve('examples', name);
    const before = await hash(file);
    const { bytes, warnings, meta } = await read(file);
    const model = decode(bytes);
    assert.deepEqual(warnings, []);
    assert.equal(model.bodies.length, count);
    assert.equal(await hash(file), before);
    if (name === assembly) {
      assert.deepEqual(groupPath('Inner race', meta), ['Bearing']);
      assert.equal(meta.linked.length, 2);
      const inner = model.bodies.find((b) => b.name === 'Inner race')!;
      assert(inner.edges.some((edge) => diameter(edge)?.value === 'Ø 20 mm'));
      assert.equal(bounds(model.bodies).value, 'X 120   Y 44   Z 71 mm');
    }
  }
});

test(
  'a changed nested part updates the world mesh without writing to sources',
  integration,
  async (t) => {
    const dir = await mkdtemp(join(await temporaryRoot(cli!), 'SolidScope space & links-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    await cp('examples', dir, { recursive: true });
    const outer = join(dir, 'Outer.scasm'),
      child = join(dir, 'Housing.sc');
    execFileSync(cli!, ['run', '-', '--save', await programPath(cli!, outer), '--quiet'], {
      cwd: dir,
      input: JSON.stringify({
        commands: [
          {
            command: 'component.insert_design',
            params: { path: assembly, name: 'Module', structure: true },
          },
          { command: 'occurrence.copy', params: { component: 'Module', translate: [170, 0, 0] } },
        ],
      }),
    });
    execFileSync(cli!, [
      'run',
      '--in',
      await programPath(cli!, resolve('examples/Housing.sc')),
      '--param',
      'd1=130',
      '--save',
      await programPath(cli!, child),
      '--quiet',
    ]);
    const files = [outer, join(dir, assembly), child, join(dir, 'Bearing.scprt')];
    const before = await Promise.all(files.map(hash));
    const result = await read(outer, (paths) => assert.deepEqual(paths.sort(), files.slice(1).sort()));
    assert.deepEqual(result.warnings, []);
    const { bodies } = decode(result.bytes);
    assert.equal(bodies.length, 8);
    assert.equal(bounds(bodies).value, 'X 300   Y 44   Z 71 mm');
    const copy = bodies.find((b) => b.name.startsWith('Inner race '))!;
    assert.deepEqual(groupPath(copy.name, result.meta), ['Module:2', 'Bearing:1']);
    assert.deepEqual(await Promise.all(files.map(hash)), before);
    await unlink(child);
    const missing = await read(join(dir, assembly), (paths) => assert(paths.includes(child)));
    assert.match(missing.warnings.join(' '), /Missing Housing/);
  },
);

test('an aborted load is discarded', integration, async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    extract(cli!, resolve('examples/Housing.sc'), controller.signal, () => {}),
    { name: 'AbortError' },
  );
});
