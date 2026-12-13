import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
const common = { bundle: true, minify: true, legalComments: 'inline', logLevel: 'info' };
await Promise.all([
  build({
    ...common,
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    external: ['vscode', './mcp.js'],
    platform: 'node',
    target: 'node20',
    format: 'cjs',
  }),
  build({
    ...common,
    entryPoints: ['src/view/index.ts'],
    outfile: 'dist/view.js',
    platform: 'browser',
    target: 'es2022',
  }),
  copyFile('src/view/view.css', 'dist/view.css'),
]);

// Keep the optional MCP runtime out of the preview activation path.
const { metafile } = await build({
  ...common,
  entryPoints: ['src/mcp.ts'],
  outfile: 'dist/mcp.js',
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  metafile: true,
});
const packages = new Set(
  Object.keys(metafile.inputs)
    .map((path) => path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1])
    .filter(Boolean),
);
const { readdir, readFile, writeFile } = await import('node:fs/promises');
const notices = [];
for (const dir of [...packages].sort()) {
  const license = (await readdir(dir)).find((name) => /^licen[sc]e(\.(md|txt))?$/i.test(name));
  if (!license) throw Error('Missing license for ' + dir);
  notices.push(dir + '\n' + (await readFile(dir + '/' + license, 'utf8')));
}
await writeFile('dist/mcp-licenses.txt', notices.join('\n\n'));
