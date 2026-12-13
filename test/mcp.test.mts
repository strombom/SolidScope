import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { listen, Action } from '../src/mcp';

test('local MCP validates connections and arguments and revokes access on stop', async (t) => {
  const requests: Action[] = [];
  const endpoint = await listen(async (action) => {
    requests.push(action);
    if (action.tool === 'image') return 'aGVsbG8=';
    if (action.tool === 'features') throw new Error('Unknown body');
    return { visible: ['Housing'] };
  }, 'test');
  const client = new Client({ name: 'solidscope-test', version: '1' });
  t.after(async () => {
    await client.close();
    endpoint.dispose();
  });
  const { url, headers } = endpoint;
  assert.equal((await fetch(url)).status, 401);
  assert.equal(
    (await fetch(url, { headers: { ...headers, Origin: 'https://example.com' } })).status,
    403,
  );
  assert.equal((await fetch(url, { headers })).status, 405);
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'features',
    'image',
    'measure',
    'model',
    'view',
    'visibility',
  ]);
  const call = (name: string, args = {}) => client.callTool({ name, arguments: args });
  assert.equal((await call('model', { path: 'secret.sc' })).isError, true);
  assert.equal((await call('view', { camera: 'unsupported' })).isError, true);
  assert.equal((await call('measure', { kind: 'edge', edge: -1 })).isError, true);
  assert.equal((await call('save')).isError, true);
  assert.equal(requests.length, 0);
  assert.deepEqual((await call('model')).content, [{ type: 'text', text: '{"visible":["Housing"]}' }]);
  assert.equal((await call('features', { body: 'Unknown' })).isError, true);
  assert.deepEqual((await call('image')).content, [
    { type: 'image', mimeType: 'image/png', data: 'aGVsbG8=' },
  ]);
  await call('view', { camera: 'Front', style: 'wireframe' });
  assert.deepEqual(requests.at(-1), { tool: 'view', args: { camera: 'Front', style: 'wireframe' } });
  await client.close();
  endpoint.dispose();
  await assert.rejects(fetch(url, { headers }));
});
