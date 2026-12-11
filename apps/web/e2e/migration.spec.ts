import { test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { apiEnv, E2E } from './env';
const run = promisify(execFile);
const folder = process.env.SKYTECH_LOCAL_IMPORT_PACKAGE;
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test('verify local source package through the protected reader', async () => {
  test.skip(!folder, 'Run with a local private import package');
  if (!folder) return;
  if ((process.env.SKYTECH_E2E_PASSWORD?.length ?? 0) < 32 || !process.env.SKYTECH_E2E_DB_NAME)
    throw Error('Use an isolated test database and a fresh random password for this run');
  test.setTimeout(300000);
  const importer = fileURLToPath(
    new URL('../../api/dist/content/import-library.js', import.meta.url),
  );
  const verify = fileURLToPath(new URL('../../../scripts/import/verify.mjs', import.meta.url));
  await run(process.execPath, [importer, '--folder', folder, '--apply'], {
    env: { ...process.env, ...apiEnv },
  });
  const result = await run(process.execPath, [verify, folder, E2E.webUrl], {
    env: {
      ...process.env,
      SKYTECH_QA_PASSWORD: E2E.admin.password,
      SKYTECH_QA_EMAIL: E2E.admin.email,
    },
  });
  process.stdout.write(result.stdout);
});
