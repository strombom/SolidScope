import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, delimiter, isAbsolute, resolve, dirname } from 'node:path';
import { configuredPath, inWsl, linkedPath, programPath, temporaryRoot, windowsExecutable } from './wsl';
import type { Component, Metadata, Preview } from './model';

export async function executable(kind: 'cli' | 'app', configured: string): Promise<string> {
  const desktop = kind === 'app';
  if (configured) {
    configured = await configuredPath(configured);
    if (!isAbsolute(configured))
      throw new Error('Choose an absolute path for solidscope.' + kind + 'Path.');
    if (process.platform === 'darwin' && configured.endsWith('.app'))
      return join(configured, 'Contents/MacOS', desktop ? 'SolidCraft' : 'solidcraft-cli');
    return configured;
  }
  const windows = process.platform === 'win32';
  const base = desktop
    ? process.platform === 'darwin'
      ? 'SolidCraft'
      : 'solidcraft'
    : 'solidcraft-cli';
  const name = base + (windows ? '.exe' : '');
  const locations = (process.env.PATH ?? '').split(delimiter).filter((d) => isAbsolute(d));
  if (windows) {
    if (process.env.LOCALAPPDATA)
      locations.push(join(process.env.LOCALAPPDATA, 'Programs', 'SolidCraft'));
    if (process.env.ProgramFiles) locations.push(join(process.env.ProgramFiles, 'SolidCraft'));
  } else {
    locations.push('/usr/local/bin', '/opt/homebrew/bin', join(homedir(), '.local/bin'));
    if (process.platform === 'darwin')
      locations.push(
        '/Applications/SolidCraft.app/Contents/MacOS',
        join(homedir(), 'Applications/SolidCraft.app/Contents/MacOS'),
      );
  }
  const native = locations.map((d) => join(d, name)).find((p) => existsSync(p));
  const found = native ?? (inWsl ? await windowsExecutable(base, locations) : undefined);
  if (!found)
    throw new Error('Cannot find ' + name + '. Install SolidCraft or set solidscope.' + kind + 'Path.');
  return found;
}

function invoke(
  cli: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
  input?: string,
): Promise<string> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = execFile(
      cli,
      args,
      { cwd, windowsHide: true, timeout: 120_000, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (error, out, err) => {
        signal.removeEventListener('abort', cancel);
        if (signal.aborted) return reject(signal.reason);
        if (error) {
          const message =
            error.code === 'ENOENT'
              ? 'Check solidscope.cliPath. The CLI executable was not found.'
              : error.killed
                ? 'SolidCraft CLI timed out or exceeded the output limit.'
                : (err.trim() || error.message).slice(0, 1200);
          reject(new Error(message));
        } else resolve(out);
      },
    );
    // Wait for process exit before deleting its working directory, including on Windows.
    const cancel = () => child.kill();
    signal.addEventListener('abort', cancel, { once: true });
    child.stdin?.on('error', () => {}).end(input);
  });
}

interface Link {
  component: number;
  name: string;
  file: string;
  found: boolean | null;
  changed: boolean | null;
  configuration?: string | number;
  parameters?: Record<string, string>;
  host?: string;
  importer?: unknown;
}
type Results = [
  { links: Link[] },
  { components: Component[] },
  { bodies: Metadata['colors'] },
  { bodies: { name: string; definition: string }[] },
];
interface Command {
  command: string;
  params?: Record<string, unknown>;
}
const queries: Command[] = [
  { command: 'component.links' },
  { command: 'component.list' },
  { command: 'appearance.list', params: { active_only: true } },
  { command: 'inspect.measure', params: { names_only: true } },
];

export async function extract(
  cli: string,
  source: string,
  signal: AbortSignal,
  watch: (paths: string[]) => void,
): Promise<Preview> {
  const dir = await mkdtemp(join(await temporaryRoot(cli), 'solidscope-'));
  const dependencies = new Set<string>();
  const warnings: string[] = [];
  const resolved = new Map<string, string>();
  const visiting = new Set<string>();
  let serial = 0;
  let metadata: Results | undefined;

  // 'run -' reads only the extension's inspection script from stdin. The original
  // file is always a design input and all outputs live in this preview's directory.
  async function inspect(file: string, commands: Command[], output?: string) {
    const args = ['run', '-', '--in', await programPath(cli, file), '--results'];
    if (output) args.push('--save', await programPath(cli, output));
    const json = await invoke(cli, args, dir, signal, JSON.stringify({ commands }));
    return JSON.parse(json);
  }

  // Resolve children first. SolidCraft can cache a subassembly whose own file
  // did not change even after one of its parts changed.
  async function prepare(file: string): Promise<string> {
    const cached = resolved.get(file);
    if (cached) return cached;
    if (visiting.has(file)) throw new Error('Circular assembly link to ' + file);
    visiting.add(file);
    const root = file === source;
    const checks = root ? queries : queries.slice(0, 1);
    let results = await inspect(file, checks);
    const links: Link[] = results[0].links;
    const edits: Command[] = [];
    const changed: number[] = [];
    for (const link of links) {
      const linkedFile = link.file && (await linkedPath(cli, file, link.file, link.host));
      if (!linkedFile || link.found === null) {
        warnings.push('Skipped unavailable or network link ' + link.name + '.');
        continue;
      }
      const child = resolve(dirname(file), linkedFile);
      dependencies.add(child);
      if (!link.found) {
        warnings.push('Missing ' + link.name + '. Geometry may be cached or incomplete.');
        continue;
      }
      if (link.importer || !/\.sc(prt|asm)?$/i.test(child)) {
        if (link.changed !== false)
          warnings.push('Refresh imported geometry in SolidCraft: ' + link.name);
        continue;
      }
      const prepared = await prepare(child);
      if (prepared !== child) {
        edits.push({
          command: 'component.relink',
          params: {
            component: link.component,
            path: await programPath(cli, prepared),
            configuration: link.configuration,
            parameters: link.parameters,
          },
        });
      } else if (link.changed !== false) changed.push(link.component);
    }
    if (changed.length)
      edits.push({ command: 'component.update_links', params: { components: changed } });
    let design = file;
    if (edits.length) {
      design = join(dir, `linked-${serial++}.sc`);
      const updated = await inspect(file, [...edits, ...checks], design);
      for (const report of updated.slice(0, edits.length)) {
        if (report.failed?.length)
          throw new Error(
            'Link refresh failed: ' + report.failed.map((f: { error: string }) => f.error).join(', '),
          );
        warnings.push(...(report.warnings ?? []).map(String));
      }
      results = updated.slice(edits.length);
    }
    if (root) metadata = results;
    visiting.delete(file);
    resolved.set(file, design);
    return design;
  }

  try {
    let design: string;
    try {
      design = await prepare(source);
    } finally {
      if (dependencies.size || metadata) watch([...dependencies]);
    }
    const results = metadata!;
    const meta: Metadata = {
      components: results[1].components,
      colors: results[2].bodies,
      definitions: Object.fromEntries(results[3].bodies.map((b) => [b.name, b.definition])),
      linked: results[0].links.map((l) => l.component),
    };
    const target = join(dir, 'preview.json');
    await invoke(
      cli,
      ['export-snapshot', await programPath(cli, design), '--out', await programPath(cli, target)],
      dir,
      signal,
    );
    if ((await stat(target)).size > 256 * 1024 * 1024)
      throw new Error('Snapshot exceeds 256 MiB. Open a smaller subassembly.');
    return { bytes: new Uint8Array(await readFile(target, { signal })), meta, warnings };
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
