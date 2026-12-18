import { test, expect } from '@playwright/test';
import { E2E } from './env';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
test('private lesson, scoped search, download, bookmarks and A4 printing', async ({
  page,
  request,
}) => {
  const digest = createHash('sha256')
    .update('Synthetic attachment for access control')
    .digest('hex');
  const file = '/api/admin/library/files/' + digest + '/download';
  const url = '/learning/academy/test-course';
  expect((await request.get(file)).status()).toBe(401);
  const anonymous = await request.get(
    '/api/v1/search?q=' + encodeURIComponent('изоляции библиотеки'),
  );
  expect(await anonymous.json()).toEqual([]);
  await page.goto(url);
  await expect(page).toHaveURL(/admin\/login/);
  for (const account of [E2E.author, E2E.admin]) {
    const login = await page.request.post('/api/admin/auth/login', {
      headers: { Origin: E2E.webUrl },
      data: account,
    });
    expect(login.ok()).toBe(true);
    if (account === E2E.author) expect((await page.request.get(file)).status()).toBe(403);
  }
  await page.goto('/learning');
  await expect(page.getByRole('heading', { name: 'Учебные направления' })).toBeVisible();
  await page.locator('.learning-card').filter({ hasText: 'Академия инфраструктуры' }).click();
  await expect(
    page.getByRole('heading', { name: 'Академия инфраструктуры', exact: true }),
  ).toBeVisible();
  await page.locator('.learning-card').filter({ hasText: 'Учебный стенд' }).click();
  await expect(page.getByRole('heading', { name: 'Темы раздела' })).toBeVisible();
  await page
    .locator('.learning-topic-list')
    .getByRole('link', { name: /Проверка изоляции библиотеки/ })
    .click();
  await expect(page).toHaveURL(url);
  await page.goto('/search?q=' + encodeURIComponent('изоляции библиотеки'));
  await page.getByRole('link', { name: 'Проверка изоляции библиотеки' }).click();
  await expect(page.getByRole('heading', { name: 'Диагностика' })).toBeVisible();
  await expect(page.locator('pre code')).toHaveText('Get-Date');
  const attachment = await page.request.get(file);
  expect(await attachment.text()).toBe('Synthetic attachment for access control');
  expect(attachment.headers()['cache-control']).toContain('no-store');
  expect(attachment.headers()['content-disposition']).toContain('attachment');
  await page.getByRole('button', { name: 'В избранное' }).click();
  await page.goto('/learning?view=favorites');
  await page.getByRole('link', { name: 'Проверка изоляции библиотеки' }).click();
  await expect(page).toHaveURL(url);
  const lessonTabs = page.getByRole('navigation', { name: 'Части урока' });
  await lessonTabs.getByRole('link', { name: 'Команды', exact: true }).click();
  await expect(page).toHaveURL((current) => current.searchParams.get('part') === 'Команды');
  await expect(page.locator('.article-body pre')).toContainText('Get-Date');
  await page.goto(url);
  const dir = process.env.SKYTECH_LOCAL_QA;
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1280, 720],
    [1920, 1080],
    [3440, 1440],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (dir) {
      await page.screenshot({ path: join(dir, 'reader-' + String(width) + '.png') });
      await page.goto('/');
      await page.screenshot({ path: join(dir, 'after-' + String(width) + '.png') });
      await page.goto(url);
    }
  }
  await page.goto('/learning/print?view=academy');
  await expect(page.locator('.print-reader article pre code')).toHaveText('Get-Date');
  const pdf = await page.pdf({
    preferCSSPageSize: true,
    ...(dir && { path: join(dir, 'library-test.pdf') }),
  });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
});

test('create a course and extend its nested topics from the catalog', async ({ page }) => {
  const login = await page.request.post('/api/admin/auth/login', {
    headers: { Origin: E2E.webUrl },
    data: E2E.admin,
  });
  expect(login.ok()).toBe(true);
  await page.goto('/learning?view=workspace');
  await page.getByRole('link', { name: 'Добавить курс' }).click();
  await expect(page.getByLabel('Коллекция')).toHaveValue('workspace');
  await expect(page.getByLabel('Тип материала')).toHaveValue('module');
  await page.getByLabel('Название').fill('Новый курс для проверки');
  await page.getByRole('button', { name: 'Создать и открыть редактор' }).click();
  await page.waitForURL(/\/admin\/content\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'В библиотеке' }).click();
  await expect(page.getByRole('heading', { name: 'Новый курс для проверки' })).toBeVisible();
  await page.getByRole('link', { name: 'Добавить подраздел' }).click();
  await expect(page.getByLabel('Путь раздела')).toHaveValue('Новый курс для проверки');
  await page.getByLabel('Название').fill('Новая тема для проверки');
  await page.getByRole('button', { name: 'Создать и открыть редактор' }).click();
  await page.waitForURL(/\/admin\/content\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'В библиотеке' }).click();
  await expect(page.getByRole('heading', { name: 'Новая тема для проверки' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Хлебные крошки' })
    .getByRole('link', { name: 'Новый курс для проверки' })
    .click();
  await expect(page.getByRole('heading', { name: 'Темы раздела' })).toBeVisible();
  await expect(
    page.locator('.learning-topic-list').getByRole('link', { name: /Новая тема для проверки/ }),
  ).toBeVisible();
});
