import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { listen } from '../src/mcp';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { executable, extract } from '../src/cli';

async function main() {
  const cli = await executable('cli', process.env.SOLIDCRAFT_CLI ?? '');
  const file = 'Pillow block.scasm';
  const { bytes, ...model } = await extract(
    cli,
    resolve('examples', file),
    new AbortController().signal,
    () => {},
  );
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1160, height: 720 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.route('http://preview.local/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/data') return route.fulfill({ body: Buffer.from(bytes) });
      if (path === '/view.js' || path === '/view.css') return route.fulfill({ path: 'dist' + path });
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>
        <meta charset="utf-8"><link rel="stylesheet" href="/view.css">
        <body class="vscode-dark"><script>
        window.acquireVsCodeApi=()=>({postMessage:async ({type,id,result,error})=>{
          if(type==='agentResult')return postMessage({type:'reply',id,result,error});
          if(type!=='ready')return;
          postMessage({type:'loading',file:${JSON.stringify(file)}});
          const bytes=new Uint8Array(await (await fetch('/data')).arrayBuffer());
          postMessage({type:'model',bytes,...${JSON.stringify(model)}});
        }});
        </script><script src="/view.js"></script>`,
      });
    });
    await page.goto('http://preview.local/');
    await page.getByText('4 bodies', { exact: true }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
    await page.click('#measure');
    await page.click('#Bounds');
    assert.match(await page.innerText('#value'), /X 120.*Y 44.*Z 71 mm/);
    assert.match(await page.innerText('#quality'), /Mesh/);
    await page.click('#close');
    await page.getByRole('button', { name: 'Hide Housing' }).click();
    assert.equal(await page.innerText('#counts'), '3 of 4 bodies');
    await page.getByRole('button', { name: 'Isolate Inner race' }).click();
    assert.equal(await page.innerText('#counts'), '1 of 4 bodies');
    await page.click('#all');
    await page.selectOption('#views', 'Front');
    await page.click('#fit');
    await page.click('#measure');
    await page.click('#Diameter');
    const canvas = await page.locator('#canvas').boundingBox();
    assert(canvas);
    const x = canvas.x + canvas.width / 2,
      y = canvas.y + canvas.height / 2;
    const mm = 0.74 * Math.min(canvas.width / 120, canvas.height / 71);
    await page.mouse.click(x + 10.3 * mm, y - 5.5 * mm);
    assert.equal(await page.innerText('#quality'), 'Exact CAD');
    assert.equal(await page.innerText('#value'), 'Ø 20 mm');
    await page.click('#Edge');
    await page.mouse.click(x, y + 35.3 * mm);
    assert.equal(await page.innerText('#value'), '106 mm');
    await page.click('#Distance');
    for (const dx of [-20, 20]) await page.mouse.click(x + dx * mm, y + 30 * mm);
    assert.equal(await page.innerText('#value'), '40 mm');
    assert.match(await page.innerText('#quality'), /Mesh/);
    assert.equal(await page.innerText('#distanceX'), '40 mm');
    assert.equal(await page.innerText('#distanceY'), '0 mm');
    assert.equal(await page.innerText('#distanceZ'), '0 mm');
    // Just outside the silhouette, pick a vertex and the opposite edge's midpoint.
    await page.mouse.move(x - 53 * mm, y + 35.5 * mm + 5);
    assert.match(await page.innerText('#prompt'), /Vertex/);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(x + 4, y + 23.5 * mm);
    assert.match(await page.innerText('#prompt'), /Midpoint/);
    await page.mouse.down();
    await page.mouse.up();
    assert.equal(await page.innerText('#quality'), 'Exact CAD');
    assert.equal(await page.innerText('#distanceX'), '53 mm');
    assert.equal(await page.innerText('#distanceY'), '0 mm');
    assert.equal(await page.innerText('#distanceZ'), '12 mm');
    // The center of the open bore has no mesh under the cursor.
    await page.mouse.move(x, y - 5.5 * mm);
    assert.match(await page.innerText('#prompt'), /Center/);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.click(x, y + 35.5 * mm);
    assert.equal(await page.innerText('#quality'), 'Exact CAD');
    assert.equal(await page.innerText('#distanceX'), '0 mm');
    assert.equal(await page.innerText('#distanceY'), '2 mm');
    assert.equal(await page.innerText('#distanceZ'), '41 mm');
    await page.click('#Angle');
    for (const [dx, dy] of [
      [-20, 30],
      [0, 30],
      [0, 25],
    ])
      await page.mouse.click(x + dx * mm, y + dy * mm);
    assert.equal(await page.innerText('#value'), '90°');
    assert.equal(await page.isVisible('#distances'), false);
    await page.click('#close');
    await page.click('#wire');
    await page.evaluate(() => (document.body.className = 'vscode-light'));
    await page.selectOption('#views', 'Isometric');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + 25, { steps: 5 });
    await page.mouse.up();
    assert.equal(await page.inputValue('#views'), 'Custom');
    await page.mouse.wheel(0, -150);
    await page.click('#shaded');
    await page.click('#fit');
    if (process.env.LIGHT_SCREENSHOT) await page.screenshot({ path: process.env.LIGHT_SCREENSHOT });
    const endpoint = await listen(
      (action) =>
        page.evaluate(
          (action) =>
            new Promise((resolve, reject) => {
              const id = String(Math.random());
              window.onmessage = ({ data }) => {
                if (data.type !== 'reply' || data.id !== id) return;
                window.onmessage = null;
                if (data.error) reject(new Error(data.error));
                else resolve(data.result);
              };
              window.postMessage({ type: 'agent', action, id }, '*');
            }),
          action,
        ),
      'test',
    );
    const client = new Client({ name: 'browser-test', version: '1' });
    try {
      await client.connect(
        new StreamableHTTPClientTransport(new URL(endpoint.url), {
          requestInit: { headers: endpoint.headers },
        }),
      );
      async function tool(name: string, args: Record<string, unknown> = {}) {
        const result = await client.callTool({ name, arguments: args });
        assert(!result.isError, JSON.stringify(result.content));
        const first = (result.content as { text: string }[])[0];
        return JSON.parse(first.text).result;
      }
      const body = 'Inner race';
      assert.equal((await tool('model')).bodies.length, 4);
      const features = await tool('features', { body });
      const rims = features.edges.filter(
        (e: { curve: { radius: number } }) => Math.abs(e.curve.radius - 10) < 1e-6,
      );
      const edge = rims[0].index;
      assert.deepEqual(await tool('measure', { kind: 'diameter', body, edge }), {
        value: 'Ø 20 mm',
        exact: true,
      });
      const points = rims.map(({ index }: { index: number }) => ({ body, kind: 'center', index }));
      assert.deepEqual(await tool('measure', { kind: 'distance', points }), {
        value: '38.7 mm',
        exact: true,
        axisDistances: { x: '0 mm', y: '38.7 mm', z: '0 mm' },
      });
      await tool('view', { camera: 'Front' });
      await page.click('#measure');
      await page.mouse.click(x - 53 * mm, y + 35.5 * mm);
      await page.mouse.click(x, y + 23.5 * mm);
      assert.deepEqual((await tool('model')).measurement.axisDistances, {
        x: '53 mm',
        y: '0 mm',
        z: '12 mm',
      });
      const isolated = await tool('visibility', { action: 'isolate', bodies: [body] });
      assert.equal(isolated.measurement, null);
      assert.equal(isolated.visibleBounds.exact, false);
      assert.equal(await page.innerText('#counts'), '1 of 4 bodies');
      await tool('view', { camera: 'Front', style: 'wireframe' });
      assert.equal(await page.inputValue('#views'), 'Front');
      assert.equal(await page.getAttribute('#wire', 'aria-pressed'), 'true');
      const screenshot = await client.callTool({ name: 'image', arguments: {} });
      assert.match((screenshot.content as { data: string }[])[0].data, /^iVBORw0KGgo/);
      await tool('visibility', { action: 'restore' });
      assert.equal(await page.innerText('#counts'), '4 bodies');
    } finally {
      await client.close();
      endpoint.dispose();
    }
    assert.deepEqual(errors, []);
    console.log('Browser smoke test passed');
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
