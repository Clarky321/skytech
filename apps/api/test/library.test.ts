import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AdminContentDetail, LibraryCard, LibraryDetail } from '@skytech/contracts';
import { createTestApp, resetState, signedIn, type TestContext } from './helpers.js';
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await resetState(ctx);
});
describe('closed editorial library', () => {
  it('lets editors extend an existing collection with nested courses without exposing them publicly', async () => {
    const editor = await signedIn(ctx, 'editor');
    const author = await signedIn(ctx, 'author');
    const input = {
      type: 'page',
      title: 'Пользовательский курс',
      library: { source: 'practicum', path: ['Яндекс Практикум'], kind: 'module' },
    };
    await author.post('/api/admin/content', input).expect(403);
    const course = (await editor.post('/api/admin/content', input).expect(201))
      .body as AdminContentDetail;
    expect(course.privateLibrary).toBe(true);
    expect(course.libraryPath).toMatch(/^\/learning\/practicum\//);
    expect(course.allowedActions).not.toContain('publish');
    await editor.post('/api/admin/content', input).expect(409);
    const material = (
      await editor
        .post('/api/admin/content', {
          ...input,
          title: 'Практическое задание',
          library: { ...input.library, kind: 'lesson', path: ['Яндекс Практикум', input.title] },
        })
        .expect(201)
    ).body as AdminContentDetail;
    const result = (await editor.get('/api/admin/library/catalog').expect(200))
      .body as LibraryCard[];
    expect(result.find((card) => card.id === material.id)?.meta).toMatchObject({
      source: 'practicum',
      path: ['Яндекс Практикум', input.title],
      kind: 'lesson',
    });
    await ctx
      .http()
      .get('/api/v1/pages/' + material.draft.slug)
      .expect(404);
    await editor
      .put('/api/admin/library/' + course.id + '/location', {
        version: course.version,
        path: ['Новый раздел'],
        order: 2,
      })
      .expect(200);
    const moved = (await editor.get('/api/admin/library/catalog').expect(200))
      .body as LibraryCard[];
    expect(moved.find((card) => card.id === material.id)?.meta.path).toEqual([
      'Новый раздел',
      input.title,
    ]);
  });
  it('isolates private material across search, file upload, hierarchy and the CMS workflow', async () => {
    const editor = await signedIn(ctx, 'editor');
    const title = 'Уникальный закрытый справочник';
    const created = (
      await editor
        .post('/api/admin/content', {
          type: 'page',
          title,
          staffOnly: true,
          template: 'Troubleshooting',
        })
        .expect(201)
    ).body as AdminContentDetail;
    expect(created.allowedActions).not.toContain('publish');
    expect(created.draft.body.content.length).toBeGreaterThan(10);
    const card = (
      (await editor.get('/api/admin/library/catalog').expect(200)).body as LibraryCard[]
    )[0];
    if (!card) throw Error('Missing library record');
    const path = '/api/admin/library/read/workspace/' + card.meta.key;
    expect(
      (await editor.get('/api/admin/library/search?q=' + encodeURIComponent(title))).body,
    ).toHaveLength(1);
    expect((await ctx.http().get('/api/v1/search?q=' + encodeURIComponent(title))).body).toEqual(
      [],
    );
    await ctx
      .http()
      .get('/api/v1/pages/' + created.draft.slug)
      .expect(404);
    const placement = '/api/admin/library/' + card.id + '/location';
    await editor.put(placement, { version: created.version, path: [title], order: 1 }).expect(422);
    await editor
      .put(placement, { version: created.version, path: ['Лаборатория'], order: 1 })
      .expect(200);
    await editor.put(placement, { version: created.version, path: [], order: 2 }).expect(409);
    const file = await ctx
      .http()
      .post('/api/admin/library/' + card.id + '/files')
      .set('Cookie', editor.cookie)
      .set('Origin', 'http://localhost:3000')
      .attach('file', Buffer.from('test attachment'), 'note.txt')
      .expect(201);
    const digest = (file.body as { digest: string }).digest;
    const download = '/api/admin/library/files/' + digest + '/download';
    await editor.get(download).expect(200);
    await editor.get('/api/admin/library/files/' + digest + '/image').expect(404);
    const author = await signedIn(ctx, 'author');
    await author.get(path).expect(403);
    await author.get(download).expect(403);
    expect([403, 404]).toContain((await author.get('/api/admin/content/' + card.id)).status);
    const detail = (await editor.get(path)).body as LibraryDetail;
    await editor
      .post('/api/admin/content/' + card.id + '/archive', { version: detail.version })
      .expect(200);
    await editor.get(path).expect(404);
    await editor.get(download).expect(404);
  });
});
