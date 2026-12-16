import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { applyMigration } from './helpers/migrations.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

test('compiled site serves public assets and preserves API routing on one origin', async t => {
  // Build from source so a fresh checkout cannot accidentally test old dist files.
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'pipe' });
  const output = await mkdtemp(join(tmpdir(), 'tocaregalo-site-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--config',
    'wrangler.site.jsonc', '--dry-run', '--outdir', output], {
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: 'pipe',
  });
  // This file is deliberately valid JSON as well as JSONC. Use its routing settings,
  // rather than reimplementing different hosting rules just for the test.
  const config: unknown = JSON.parse(await readFile('wrangler.site.jsonc', 'utf8'));
  assert.ok(isRecord(config) && isRecord(config.assets) && isRecord(config.vars));
  assert.ok(typeof config.compatibility_date === 'string' && typeof config.assets.directory === 'string');
  assert.ok(config.assets.not_found_handling === 'none');
  assert.ok(Array.isArray(config.assets.run_worker_first)
    && config.assets.run_worker_first.every((path: unknown) => typeof path === 'string'));
  const assets = join(output, 'assets');
  await cp(resolve(config.assets.directory), assets, { recursive: true });
  // Even accidental public files at reserved paths must never shadow API handlers.
  await mkdir(join(assets, 'api'));
  await writeFile(join(assets, 'api', 'me'), '<html>public collision</html>');
  await writeFile(join(assets, 'health'), '<html>public collision</html>');
  const origin = 'https://site.example.test';
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: 'site-test', modules: true,
    script: await readFile(join(output, 'worker.js'), 'utf8'),
    compatibilityDate: config.compatibility_date, d1Databases: ['DB'],
    bindings: { ...config.vars, APP_ORIGIN: origin },
    assets: { directory: assets,
      routerConfig: { has_user_worker: true },
      assetConfig: { not_found_handling: config.assets.not_found_handling },
      run_worker_first: config.assets.run_worker_first },
  }] }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  for (const name of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
    await applyMigration(db, name);
  }

  const publicPages = [
    ['/', 'Organiza tu amigo invisible', 'https://tocaregalo.es/'],
    ['/sorteo-amigo-invisible/', 'Organiza tu sorteo de amigo invisible online', 'https://tocaregalo.es/sorteo-amigo-invisible/'],
    ['/como-organizar-amigo-invisible/', 'Cómo organizar un amigo invisible', 'https://tocaregalo.es/como-organizar-amigo-invisible/'],
    ['/reglas-amigo-invisible/', 'Reglas para el amigo invisible', 'https://tocaregalo.es/reglas-amigo-invisible/'],
    ['/ideas-regalos-amigo-invisible/', 'Ideas de regalos para el amigo invisible', 'https://tocaregalo.es/ideas-regalos-amigo-invisible/'],
    ['/contacto/', 'Contacta con nosotros', 'https://tocaregalo.es/contacto/'],
  ] as const;
  for (const [path, heading, canonical] of publicPages) {
    const response = await mf.dispatchFetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('Content-Type') ?? '', /text\/html/, path);
    const html = await response.text();
    assert.match(html, /<html lang="es">/i, path);
    assert.match(html, new RegExp(`<h1[^>]*>${heading}`), path);
    assert.match(html, new RegExp(`<link rel="canonical" href="${canonical.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">`), path);
    assert.match(html, /property="og:title"/, path);
    assert.match(html, /href="\/app\/#login"/, path);
    if (path !== '/contacto/') assert.match(html, /href="\/app\/#groups"/, path);
    assert.match(html, /href="\/privacidad\/"/, path);
    assert.match(html, /href="\/aviso-legal\/"/, path);
    assert.match(html, /href="\/contacto\/">Contacta con nosotros<\/a>/, path);
    if (path === '/contacto/') {
      assert.match(html, /name="robots" content="index, follow"/);
      assert.match(html, /application\/ld\+json/);
      assert.match(html, /id="contact-form"/);
      assert.match(html, /name="subject"/);
      assert.match(html, /Máximo 2500 caracteres\./);
    }
    assert.doesNotMatch(html, /\/src\/main\.ts/, path);
  }
  const privacy = await mf.dispatchFetch(origin + '/privacidad/');
  assert.equal(privacy.status, 200);
  assert.match(privacy.headers.get('Content-Type') ?? '', /text\/html/);
  const privacyHtml = await privacy.text();
  assert.match(privacyHtml, /<h1>Privacidad<\/h1>/);
  assert.match(privacyHtml, /Alberto Buitrago Barrasa/);
  assert.match(privacyHtml, /No se ha producido un cambio de responsable/);
  assert.match(privacyHtml, /support@tocaregalo\.es/);
  assert.match(privacyHtml, /support@tocaregalo\.es/);
  assert.match(privacyHtml, /TocaRegalo no guarda el nombre, correo, asunto ni contenido de las consultas en su base de datos o logs/);
  assert.doesNotMatch(privacyHtml, /abbarrasa@gmail\.com/);
  assert.doesNotMatch(privacyHtml, /Calle Gandhi|\bNIF\b/);
  const legal = await mf.dispatchFetch(origin + '/aviso-legal/');
  assert.equal(legal.status, 200);
  assert.match(legal.headers.get('Content-Type') ?? '', /text\/html/);
  const legalHtml = await legal.text();
  assert.match(legalHtml, /<h1>Aviso legal<\/h1>/);
  assert.match(legalHtml, /Calle Gandhi, 2, 28922 Alcorcón, Madrid/);
  const root = await mf.dispatchFetch(origin + '/');
  const rootHtml = await root.text();
  assert.match(rootHtml, /location\.replace\('\/app\/' \+ location\.hash\)/);
  const app = await mf.dispatchFetch(origin + '/app/');
  assert.equal(app.status, 200);
  assert.match(app.headers.get('Content-Type') ?? '', /text\/html/);
  const appHtml = await app.text();
  assert.match(appHtml, /name="robots" content="noindex, nofollow"/);
  assert.match(appHtml, /<div id="app"><\/div>/);
  const js = appHtml.match(/src="(\/assets\/[^"\s]+\.js)"/)?.[1];
  const css = appHtml.match(/href="(\/assets\/[^"\s]+\.css)"/)?.[1];
  assert.ok(js); assert.ok(css);
  assert.match(appHtml, /<div id="app"><\/div>/);
  const appBundle = await mf.dispatchFetch(origin + js);
  const appBundleText = await appBundle.text();
  assert.match(appBundleText, /\/privacidad\//);
  assert.match(appBundleText, /\/aviso-legal\//);
  for (const [path, type] of [[js, /javascript/], [css, /text\/css/], ['/gift.svg', /image\/svg\+xml/], ['/marketing.css', /text\/css/]] as const) {
    const response = await mf.dispatchFetch(origin + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type') ?? '', type);
    assert.equal(response.headers.get('Set-Cookie'), null);
    await response.body?.cancel();
  }
  const robots = await mf.dispatchFetch(origin + '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Sitemap: https:\/\/tocaregalo\.es\/sitemap\.xml/);
  const sitemap = await mf.dispatchFetch(origin + '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  const sitemapXml = await sitemap.text();
  for (const [, , canonical] of publicPages) assert.match(sitemapXml, new RegExp(`<loc>${canonical.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>`));
  assert.doesNotMatch(sitemapXml, /\/app\//);
  const head = await mf.dispatchFetch(origin + '/', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  const health = await mf.dispatchFetch(origin + '/health');
  assert.equal(health.status, 200); assert.deepEqual(await health.json(), { status: 'ok' });
  const publicConfig = await mf.dispatchFetch(origin + '/api/public-config');
  assert.equal(publicConfig.status, 200);
  assert.equal(publicConfig.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await publicConfig.json(), { localCountryPhonePrefix: '+34' });
  const publicConfigMethod = await mf.dispatchFetch(origin + '/api/public-config', { method: 'POST' });
  assert.equal(publicConfigMethod.status, 405);
  assert.equal(publicConfigMethod.headers.get('Allow'), 'GET');
  assert.equal(publicConfigMethod.headers.get('Cache-Control'), 'no-store');
  await publicConfigMethod.body?.cancel();

  const configuredMf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: 'site-configured-prefix-test', modules: true,
    script: await readFile(join(output, 'worker.js'), 'utf8'),
    compatibilityDate: config.compatibility_date, d1Databases: ['DB'],
    bindings: { ...config.vars, APP_ORIGIN: origin, LOCAL_COUNTRY_PHONE_PREFIX: '+44' },
    assets: { directory: assets,
      routerConfig: { has_user_worker: true },
      assetConfig: { not_found_handling: config.assets.not_found_handling },
      run_worker_first: config.assets.run_worker_first },
  }] }));
  t.after(() => configuredMf.dispose());
  const configuredPublicConfig = await configuredMf.dispatchFetch(origin + '/api/public-config');
  assert.equal(configuredPublicConfig.status, 200);
  assert.equal(configuredPublicConfig.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await configuredPublicConfig.json(), { localCountryPhonePrefix: '+44' });

  for (const path of ['/api', '/api/not-found', '/assets/missing.js', '/missing-page']) {
    const response = await mf.dispatchFetch(origin + path, { headers: { 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' } });
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(await response.text(), /<html|id="app"/i);
  }
  const me = await mf.dispatchFetch(origin + '/api/me', { headers: { 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' } });
  assert.equal(me.status, 401); assert.equal(me.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await me.json(), { error: 'Unauthorized' });
  const login = await mf.dispatchFetch(origin + '/api/login');
  assert.equal(login.status, 405); assert.equal(login.headers.get('Allow'), 'POST');
  await login.body?.cancel();
  const forged = await mf.dispatchFetch(origin + '/api/login', {
    method: 'POST', headers: { Origin: 'https://other.example.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'qa@example.test', password: 'abcdef' }),
  });
  assert.equal(forged.status, 403); assert.equal(forged.headers.get('Set-Cookie'), null);
  await forged.body?.cancel();
});
