// Prepares the e2e database through the real CLI (same code paths as production):
// reset schema + migrations, create an admin and an author, seed taxonomy and articles.
// Runs inside Playwright's API webServer command, so it always finishes before the API starts.
import { tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../api/dist/cli.js', import.meta.url));

function run(args, input) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    input,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout);
    process.exit(result.status ?? 1);
  }
  process.stdout.write(result.stdout);
}

const admin = {
  email: 'e2e-admin@skytech.local',
  password: process.env.SKYTECH_E2E_PASSWORD ?? 'e2e-admin-password-123',
};
const author = {
  email: 'e2e-author@skytech.local',
  password: process.env.SKYTECH_E2E_PASSWORD ?? 'e2e-author-password-123',
};

run(['db:reset']);
run(
  [
    'user:create',
    '--email',
    admin.email,
    '--name',
    'E2E Admin',
    '--role',
    'admin',
    '--password-stdin',
  ],
  admin.password,
);
run(
  [
    'user:create',
    '--email',
    author.email,
    '--name',
    'E2E Author',
    '--role',
    'author',
    '--password-stdin',
  ],
  author.password,
);
run(['db:seed']);
const folder = mkdtempSync(join(tmpdir(), 'skytech-library-e2e-'));
try {
  const body = Buffer.from('Synthetic attachment for access control');
  const digest = createHash('sha256').update(body).digest('hex');
  mkdirSync(join(folder, 'blobs'));
  writeFileSync(join(folder, 'blobs', digest), body);
  const entry = {
    title: 'Проверка изоляции библиотеки',
    excerpt: 'Тестовый урок навигации и печати',
    meta: {
      source: 'academy',
      key: 'test-course',
      kind: 'lesson',
      path: ['Учебный стенд'],
      order: 1,
      sourceVersion: '1',
      files: [{ name: 'example.txt', digest }],
    },
    body: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Диагностика' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Изолированный образец — проверьте настройки перед продолжением.',
            },
          ],
        },
        {
          type: 'codeBlock',
          attrs: { language: 'powershell' },
          content: [{ type: 'text', text: 'Get-Date' }],
        },
      ],
    },
  };
  writeFileSync(join(folder, 'entries.json'), JSON.stringify([entry]));
  const importer = fileURLToPath(
    new URL('../../api/dist/content/import-library.js', import.meta.url),
  );
  for (const status of ['MIGRATED', 'UNCHANGED']) {
    const result = spawnSync(process.execPath, [importer, '--folder', folder, '--apply'], {
      encoding: 'utf8',
    });
    if (result.status !== 0 || JSON.parse(result.stdout)[status] !== 1)
      throw Error('Library fixture import failed: ' + status);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
