/** Offline renderer used only by the importer. Store raster images in the private package. */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const [academy, folder] = process.argv.slice(2);
const bundle = await readFile(
  join(resolve(academy), 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'),
  'utf8',
);
const sha = (value) => createHash('sha256').update(value).digest('hex');
const cache = join(resolve(folder), 'diagram-cache', sha(bundle));
await mkdir(cache, { recursive: true });
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const sources = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const result = {};
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({
    offline: true,
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  await ctx.route('**/*', (r) => r.abort());
  const page = await ctx.newPage();
  await page.setContent('<main style="width:max-content;background:white;padding:16px"></main>');
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() =>
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      flowchart: { htmlLabels: false, useMaxWidth: false },
      theme: 'neutral',
      deterministicIds: true,
    }),
  );
  for (const source of sources) {
    if (
      !/^\s*flowchart\b/.test(source) ||
      source.length > 40000 ||
      /^\s*(click|%%\{|---)/im.test(source)
    )
      throw Error('Unsupported diagram; review the private source');
    const key = sha(source),
      path = join(cache, key + '.png');
    let png;
    try {
      png = await readFile(path);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      await page.evaluate(async (data) => {
        const out = await window.mermaid.render('diagram', data);
        document
          .querySelector('main')
          .replaceChildren(
            new DOMParser().parseFromString(out.svg, 'image/svg+xml').documentElement,
          );
      }, source);
      png = await page.locator('main').screenshot();
      await writeFile(path, png);
    }
    const digest = sha(png);
    await writeFile(join(folder, 'blobs', digest), png);
    result[key] = digest;
  }
} finally {
  await browser.close();
}
process.stdout.write(JSON.stringify(result));
