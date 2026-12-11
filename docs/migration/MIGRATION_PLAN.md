# Перенос источников

1. Сохранить исходный каталог и дерево Confluence за пределами checkout. Зафиксировать порядок, стабильные ключи, ресурсы и контрольные суммы.
2. Преобразовать содержимое в допустимые узлы редактора. Каждую ссылку сопоставить с ключом материала или вложения. Неперенесённые ссылки записать для проверки.
3. Проверить пакет и получить план операций. Закрытые файлы подготовить в приватном бакете.
4. Создать редакторские ревизии транзакционно. При совпадении хэша пропустить, при расхождении ручной и импортированной ревизий вывести конфликт.
5. Сверить количества и повторить запуск. Проверить доступ без сессии и через штатный интерфейс.

## Повторный запуск в PowerShell

Работайте из корня SkyTech. Каждый новый исходный снимок получает отдельный каталог. Можно использовать существующий снимок для повторной нормализации без сетевых запросов.

```powershell
$base = Join-Path $env:LOCALAPPDATA 'SkyTech\migration'
$stamp = Get-Date -Format yyyyMMdd-HHmmss
$snapshot = Join-Path $base "wiki-$stamp"
$package = Join-Path $base "package-$stamp"
$academy = Read-Host 'Путь к исходной IT Infrastructure Academy'
$python = Join-Path $base 'tools\Scripts\python.exe'
if (!(Test-Path $python)) { py -m venv "$base\tools" }
& $python -m pip install -r scripts/import/requirements.txt
pnpm install --frozen-lockfile
pnpm --filter @skytech/web exec playwright install chromium
```

Для приватного экспорта укажите начальный адрес сервера и цифровой ID корневой страницы. Введите токен Confluence в скрытом поле. При входе с паролем вместо токена задайте `CONFLUENCE_USERNAME` и `CONFLUENCE_PASSWORD` тем же способом. Клиент отправляет авторизацию только исходному origin.

```powershell
$env:CONFLUENCE_BASE_URL = Read-Host 'Адрес локального Confluence'
$env:CONFLUENCE_ROOT_PAGE_ID = Read-Host 'ID корневой страницы'
$secret = Read-Host 'Токен' -AsSecureString
try {
  $env:CONFLUENCE_TOKEN = [Net.NetworkCredential]::new('', $secret).Password
  & $python scripts/import/confluence.py $snapshot
  if ($LASTEXITCODE) { throw 'Экспорт прерван. Сохраните частичный снимок для проверки.' }
} finally {
  Remove-Item Env:CONFLUENCE_TOKEN -ErrorAction SilentlyContinue
  $secret.Dispose()
}
& $python scripts/import/remote-images.py $snapshot
& $python scripts/import/prepare.py $package --academy $academy --wiki $snapshot
if ($LASTEXITCODE) { throw 'Ошибка подготовки' }
(Get-Content "$package\issues.json" -Raw | ConvertFrom-Json).Count
```

Для работы только с wiki опустите `--academy $academy`. При совместном импорте растеризация схем использует установленный в Academy `node_modules/mermaid/dist/mermaid.min.js` и локальный Chromium. Внешние иллюстрации скачиваются без данных входа с двух разрешённых хостов издателя. Проверьте пропуски в `issues.json` перед применением.

```powershell
pnpm infra:up
pnpm db:migrate
pnpm build:api
node apps/api/dist/content/import-library.js --folder $package
# Сверьте dry-run.json и при необходимости выберите одну запись параметром --key "practicum:<ID>".
node apps/api/dist/content/import-library.js --folder $package --apply
node apps/api/dist/content/import-library.js --folder $package --apply
```

Результат второго запуска при неизменном пакете — UNCHANGED для каждой записи. Конфликт возвращает код 2 и ключ записи в отчёте. Сопоставьте новую версию источника с ручной ревизией в CMS. Можно повторить остальные записи, сохранив конфликт для редактора. Исчезновение страницы в источнике сохраняет локальную историю.

Поэлементные результаты остаются в приватном пакете. Успешная сверка браузером создаёт `verification.json`. Команды запуска проверки приведены в [тестовом отчёте](../TEST_REPORT.md).
