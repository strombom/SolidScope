import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { release, tmpdir } from 'node:os';
import { dirname, join, win32 } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const inWsl =
  process.platform === 'linux' && Boolean(process.env.WSL_DISTRO_NAME || /microsoft/i.test(release()));
export const usesWindowsPaths = (program: string) => inWsl && /\.exe$/i.test(program);
export const drivePath = (path: string) => /^[a-z]:[\\/]/i.test(path);

async function translate(flag: '-u' | '-w', path: string) {
  const { stdout } = await run('/usr/bin/wslpath', [flag, path], { timeout: 5000 });
  return stdout.replace(/\r?\n$/, '');
}

export async function programPath(program: string, file: string) {
  return usesWindowsPaths(program) ? translate('-w', file) : file;
}

export async function configuredPath(path: string) {
  return inWsl && drivePath(path) ? translate('-u', path) : path;
}

// Use a fixed command with Unicode output. Windows and WSL accounts may
// have different names, and a user profile can be on another drive.
async function windowsFolder(key: 'LOCALAPPDATA' | 'TEMP') {
  const drive = await translate('-u', 'C:\\');
  const cmd = join(drive, 'Windows', 'System32', 'cmd.exe');
  if (!existsSync(cmd)) return;
  const { stdout } = await run(cmd, ['/d', '/u', '/c', 'set', key], {
    cwd: drive,
    timeout: 5000,
    encoding: 'buffer',
  });
  const line = stdout
    .toString('utf16le')
    .split(/\r?\n/)
    .find((s) => s.toUpperCase().startsWith(key + '='));
  const directory = line?.slice(key.length + 1);
  if (directory && drivePath(directory)) return translate('-u', directory);
}

export async function windowsExecutable(name: string, locations: string[]) {
  const exe = name + '.exe';
  const fromPath = locations.map((dir) => join(dir, exe)).find((file) => existsSync(file));
  if (fromPath) return fromPath;
  const standard = await translate('-u', win32.join('C:\\Program Files', 'SolidCraft', exe));
  if (existsSync(standard)) return standard;
  const local = await windowsFolder('LOCALAPPDATA').catch(() => undefined);
  if (local) {
    const file = join(local, 'Programs', 'SolidCraft', exe);
    if (existsSync(file)) return file;
  }
}

// SolidCraft treats relinking a temporary file via a WSL UNC share as
// adding a network dependency. Keep intermediate designs on a local drive.
export async function temporaryRoot(program: string) {
  if (usesWindowsPaths(program)) {
    const temp = await windowsFolder('TEMP').catch(() => undefined);
    if (temp && existsSync(temp)) return temp;
  }
  return tmpdir();
}

// Accept only the current distribution's Windows share. Other UNC hosts
// remain excluded, even when they point to another WSL distribution.
export function localShare(path: string, distro: string) {
  const match = /^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)(?:\\(.*))?$/i.exec(path);
  if (!match || match[1].toLowerCase() !== distro.toLowerCase()) return;
  return '/' + (match[2] ?? '').replaceAll('\\', '/');
}

export async function linkedPath(program: string, parent: string, file: string, host?: string) {
  const path = file.replace(/^\\\\\?\\(?=[a-z]:\\)/i, '').replace(/^\\\\\?\\UNC\\/i, '\\\\');
  if (usesWindowsPaths(program)) {
    const windows = path.replaceAll('/', '\\');
    if (windows.startsWith('\\\\')) {
      const distro = process.env.WSL_DISTRO_NAME || (await translate('-w', '/')).split('\\')[3];
      return distro ? localShare(windows, distro) : undefined;
    }
    if (host || /^[a-z]+:\/\//i.test(path)) return;
    if (drivePath(windows)) return translate('-u', windows);
    if (win32.isAbsolute(windows)) return;
    return join(dirname(parent), windows.replaceAll('\\', '/'));
  }
  if (host || /^(?:\\\\|\/\/|[a-z]+:\/\/)/i.test(path)) return;
  return path;
}
