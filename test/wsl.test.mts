import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { executable } from '../src/cli';
import { inWsl, localShare, linkedPath, programPath, windowsExecutable } from '../src/wsl';

test('only the current WSL distribution is accepted as a local share', () => {
  const distro = 'Ubuntu-24.04';
  assert.equal(
    localShare(String.raw`\\wsl.localhost\Ubuntu-24.04\home\user\Outer assembly.scasm`, distro),
    '/home/user/Outer assembly.scasm',
  );
  assert.equal(localShare(String.raw`\\wsl$\ubuntu-24.04\tmp\Housing.sc`, distro), '/tmp/Housing.sc');
  for (const path of [
    String.raw`\\fileserver\Ubuntu-24.04\part.sc`,
    String.raw`\\wsl.localhost\Other\part.sc`,
    String.raw`\\wsl.localhost\Ubuntu-24.04-extra\part.sc`,
  ]) {
    assert.equal(localShare(path, distro), undefined);
  }
});

test('native executables keep native paths and exclude unrelated network links', async () => {
  const file = resolve('examples/Bearing.scprt');
  assert.equal(await programPath('/usr/bin/solidcraft-cli', file), file);
  assert.equal(
    await linkedPath('solidcraft-cli', file, String.raw`\\server\share\housing.sc`),
    undefined,
  );
  assert.equal(
    await linkedPath('solidcraft-cli', file, String.raw`\\?\C:\Parts\part.sc`),
    String.raw`C:\Parts\part.sc`,
  );
  assert.equal(await executable('cli', file), file);
});

test(
  'WSL converts both directions, including Windows settings and Linux paths with spaces',
  { skip: !inWsl },
  async () => {
    const cli = await executable('cli', String.raw`C:\Program Files\SolidCraft\solidcraft-cli.exe`);
    assert.ok(cli.endsWith('/Program Files/SolidCraft/solidcraft-cli.exe'));
    for (const file of [resolve('examples/Pillow block.scasm'), cli]) {
      const windows = await programPath(cli, file);
      assert.notEqual(windows, file);
      assert.equal(await linkedPath(cli, file, windows), file);
    }
    assert.equal(
      await linkedPath(cli, '/home/test/main.scasm', String.raw`parts\piece.scprt`),
      '/home/test/parts/piece.scprt',
    );
    assert.equal(
      await linkedPath(cli, '/home/test/main.scasm', String.raw`\\elsewhere\files\piece.scprt`),
      undefined,
    );
    const installed = await windowsExecutable('solidcraft-cli', []);
    if (installed)
      assert.equal(await windowsExecutable('solidcraft-cli', [dirname(installed)]), installed);
  },
);
