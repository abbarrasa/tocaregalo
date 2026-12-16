import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const manifest = JSON.parse(await readFile('.openai/hosting.json', 'utf8'));
assert.equal(manifest.project_id, 'appgprj_6afed5354a4481918750d09f1a15a385');
assert.equal(manifest.d1, 'DB');
assert.equal(manifest.r2, null);
assert.equal(manifest.static, undefined);
assert.deepEqual(JSON.parse(await readFile('dist/.openai/hosting.json', 'utf8')), manifest);
assert.deepEqual((await readdir('dist')).sort(), ['.openai', 'server']);
assert.deepEqual(await readdir('dist/server'), ['index.js']);
const script = await readFile('dist/server/index.js', 'utf8');
const module = await import('../dist/server/index.js');
assert.equal(typeof module.default.fetch, 'function');
assert.equal(typeof module.default.scheduled, 'function');

const config = JSON.parse(await readFile('wrangler.site.jsonc', 'utf8'));
const origin = 'https://site.example.test';
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
  name: 'sites-artifact', modules: true, script,
  compatibilityDate: config.compatibility_date, d1Databases: ['DB'],
  bindings: { ...config.vars, APP_ORIGIN: origin },
}] }));
try {
  const index = await mf.dispatchFetch(origin + '/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('Content-Type'), /text\/html/);
  const html = await index.text();
  assert.match(html, /TocaRegalo/);
  const marketingCss = html.match(/href="(\/marketing\.css)"/)?.[1];
  assert.ok(marketingCss);
  const app = await mf.dispatchFetch(origin + '/app/');
  assert.equal(app.status, 200);
  assert.match(app.headers.get('Content-Type'), /text\/html/);
  const appHtml = await app.text();
  const js = appHtml.match(/src="(\/assets\/[^"\s]+\.js)"/)?.[1];
  const appCss = appHtml.match(/href="(\/assets\/[^"\s]+\.css)"/)?.[1];
  assert.ok(js && appCss);
  for (const path of ['/sorteo-amigo-invisible/', '/como-organizar-amigo-invisible/', '/reglas-amigo-invisible/', '/ideas-regalos-amigo-invisible/', '/contacto/']) {
    const page = await mf.dispatchFetch(origin + path);
    assert.equal(page.status, 200, 'Expected a public page at ' + path);
    assert.match(page.headers.get('Content-Type'), /text\/html/);
    if (path === '/contacto/') {
      const contactHtml = await page.text();
      assert.match(contactHtml, /name="robots" content="index, follow"/);
      assert.match(contactHtml, /<link rel="canonical" href="https:\/\/tocaregalo\.es\/contacto\/">/);
      assert.match(contactHtml, /application\/ld\+json/);
      assert.match(contactHtml, /id="contact-form"/);
      assert.match(contactHtml, /name="message"/);
    } else await page.body?.cancel();
  }
  for (const [path, type] of [[marketingCss, /text\/css/], [js, /javascript/], [appCss, /text\/css/], ['/gift.svg', /image\/svg\+xml/]]) {
    const response = await mf.dispatchFetch(origin + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type'), type);
    assert.ok((await response.text()).length > 0);
  }
  const appCssText = await (await mf.dispatchFetch(origin + appCss)).text();
  const flagPaths = [...appCssText.matchAll(/url\(["']?(\/assets\/flags(?:@2x)?-[^"')]+\.webp)["']?\)/g)]
    .map(match => match[1]);
  assert.equal(flagPaths.length, 2, 'Expected both intl-tel-input WebP flag assets in the app stylesheet');
  for (const path of flagPaths) {
    const highResolution = path.includes('flags@2x-');
    const sourcePath = join('node_modules/intl-tel-input/dist/img', highResolution ? 'flags@2x.webp' : 'flags.webp');
    const response = await mf.dispatchFetch(origin + path);
    assert.equal(response.status, 200, 'Expected a served flag asset at ' + path);
    assert.equal(response.headers.get('Content-Type'), 'image/webp');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(sourcePath));
  }
  const robots = await mf.dispatchFetch(origin + '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('Content-Type'), /text\/plain/);
  assert.match(await robots.text(), /Sitemap: https:\/\/tocaregalo\.es\/sitemap\.xml/);
  const sitemap = await mf.dispatchFetch(origin + '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get('Content-Type'), /application\/xml/);
  const sitemapText = await sitemap.text();
  assert.match(sitemapText, /<loc>https:\/\/tocaregalo\.es\/<\/loc>/);
  assert.match(sitemapText, /<loc>https:\/\/tocaregalo\.es\/contacto\/<\/loc>/);
  assert.doesNotMatch(sitemapText, /\/app\//);
  const head = await mf.dispatchFetch(origin + '/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const health = await mf.dispatchFetch(origin + '/health');
  assert.deepEqual(await health.json(), { status: 'ok' });
  for (const path of ['/api', '/api/not-found', '/missing-page', '/assets/missing.js']) {
    const response = await mf.dispatchFetch(origin + path);
    assert.equal(response.status, 404);
    assert.doesNotMatch(await response.text(), /<html|id="app"/i);
  }
  const me = await mf.dispatchFetch(origin + '/api/me');
  assert.equal(me.status, 401);
  assert.equal(me.headers.get('Cache-Control'), 'no-store');
  const denied = await mf.dispatchFetch(origin + '/api/login', {
    method: 'POST', headers: { Origin: 'https://other.example.test', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(denied.status, 403);
  const method = await mf.dispatchFetch(origin + '/', { method: 'POST' });
  assert.equal(method.status, 405);
  console.log('Sites artifact: manifest, ESM handlers, frontend assets and same-origin API routing verified.');
} finally {
  await mf.dispose();
}
