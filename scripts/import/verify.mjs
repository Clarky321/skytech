/** Read-only acceptance check against a local SkyTech instance and its private import package. */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const requireWeb = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const { libraryEntrySchema } = requireWeb('@skytech/contracts');
const { chromium } = requireWeb('@playwright/test');
const [folder, origin] = process.argv.slice(2);
if (!folder || !['localhost', '127.0.0.1'].includes(new URL(origin).hostname))
  throw Error('Expected private package and loopback web origin');
const entries = JSON.parse(await readFile(join(folder, 'entries.json'), 'utf8')).map((e) =>
  libraryEntrySchema.parse(e),
);
const browser = await chromium.launch();
const counts = { documents: 0, files: 0, inlineImages: 0, verifiedLinks: 0, lessons: 0 };
try {
  const ctx = await browser.newContext({ baseURL: origin });
  await ctx.route('**/*', (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  const api = ctx.request;
  const anon = await browser.newContext({ baseURL: origin });
  const login = await api.post('/api/admin/auth/login', {
    headers: { Origin: origin },
    data: { email: process.env.SKYTECH_QA_EMAIL, password: process.env.SKYTECH_QA_PASSWORD },
  });
  assert.equal(login.status(), 200);
  const catalog = await (await api.get('/api/admin/library/catalog')).json();
  const cards = new Map(catalog.map((c) => [c.meta.source + ':' + c.meta.key, c]));
  const paths = new Set(entries.map((e) => '/learning/' + e.meta.source + '/' + e.meta.key));
  const files = new Map(),
    images = new Set(),
    routes = new Set();
  let picturePage, lesson;
  for (const entry of entries) {
    const key = entry.meta.source + ':' + entry.meta.key;
    const card = cards.get(key);
    assert.ok(card, 'Missing record');
    const path = '/learning/' + entry.meta.source + '/' + entry.meta.key;
    const read = await api.get(
      '/api/admin/library/read/' + entry.meta.source + '/' + entry.meta.key,
    );
    assert.equal(read.status(), 200);
    const item = await read.json();
    assert.ok(
      item.title === entry.title &&
        JSON.stringify(item.meta.path) === JSON.stringify(entry.meta.path),
      'Title or hierarchy differs',
    );
    const draft = await (await api.get('/api/admin/content/' + card.id)).json();
    assert.ok(
      JSON.stringify(libraryEntrySchema.parse({ ...entry, body: draft.draft.body }).body) ===
        JSON.stringify(entry.body),
      'Revision differs from normalized source document',
    );
    assert.equal((await anon.request.get('/api/v1/pages/' + draft.draft.slug)).status(), 404);
    for (const f of item.meta.files) files.set(f.digest, f);
    for (const m of item.html.matchAll(
      /src="(\/api\/admin\/library\/files\/([a-f0-9]{64})\/image)"/g,
    )) {
      images.add(m[1]);
      if (entry.meta.source === 'practicum') picturePage = path;
    }
    for (const m of item.html.matchAll(/href="(\/(?:learning|tools)\/[^"#?]+)"/g)) {
      if (m[1].startsWith('/learning/'))
        assert.ok(paths.has(m[1]), 'Internal link misses destination');
      else routes.add(m[1]);
      counts.verifiedLinks++;
    }
    if (entry.meta.kind === 'lesson') {
      assert.ok(item.parts.includes('Практика'));
      counts.lessons++;
      lesson ??= path;
    }
    counts.documents++;
    await read.dispose();
  }
  for (const [digest] of files) {
    const path = '/api/admin/library/files/' + digest + '/download';
    const r = await api.get(path);
    assert.equal(r.status(), 200);
    assert.ok(
      createHash('sha256')
        .update(await r.body())
        .digest('hex') === digest,
      'Invalid protected attachment',
    );
    assert.equal((await anon.request.get(path)).status(), 401);
    counts.files++;
    await r.dispose();
  }
  for (const path of images) {
    const r = await api.get(path);
    assert.equal(r.status(), 200);
    assert.equal(r.headers()['content-type'], 'image/webp');
    counts.inlineImages++;
    await r.dispose();
  }
  for (const route of routes) assert.equal((await api.get(route)).status(), 200);
  const page = await ctx.newPage();
  await page.goto(picturePage);
  const img = page.locator('.article-body img').first();
  await img.scrollIntoViewIfNeeded();
  await img.evaluate((i) => i.decode());
  await img.click();
  assert.ok(await page.locator('dialog[open]').isVisible());
  await page.keyboard.press('Escape');
  await page.goto(lesson + '?part=' + encodeURIComponent('Практика'));
  await page.locator('.article-body').waitFor();
  await page.pdf({ path: join(folder, 'sample-lesson.pdf'), preferCSSPageSize: true });
  await api.post('/api/admin/auth/logout', { headers: { Origin: origin } });
  await writeFile(
    join(folder, 'verification.json'),
    JSON.stringify(
      {
        verifiedAt: new Date().toISOString(),
        counts,
        entries: entries.map(({ meta }) => ({
          source: meta.source,
          key: meta.key,
          status: 'MIGRATED',
          target: '/learning/' + meta.source + '/' + meta.key,
        })),
        verifiedFileHashes: [...files.keys()],
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify(counts));
} finally {
  await browser.close();
}
