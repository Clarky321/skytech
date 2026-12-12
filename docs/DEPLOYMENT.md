# Локальная эксплуатация и восстановление

## Запуск

Используйте Node 24, pnpm из packageManager и Docker Desktop. На Windows из корня проекта запустите `.\scripts\dev.ps1 start`. Команды проверки, остановки и просмотра логов приведены в [runbook](runbook.md). Для запуска отдельных компонентов вручную выполните:

```powershell
pnpm install --frozen-lockfile
if (!(Test-Path .env)) { Copy-Item .env.example .env }
pnpm infra:up
pnpm db:migrate
pnpm dev
```

Сайт слушает порт 3000, API — 4000. Проверка готовности — `GET /api/health/ready`. Для новой пустой базы создайте администратора, затем заполните редакционные справочники по [runbook](runbook.md). Существующая БД с импортом уже готова к входу. Для публикации по расписанию запустите `pnpm dev:worker` в отдельном терминале.

## Проверка production-сборки

`pnpm build` собирает общие пакеты, NestJS и Next.js. `pnpm e2e` запускает скомпилированный API и `next start` на отдельных портах. Для собственного production-окружения передайте настройки БД, cookie, origin и S3 через окружение процессов. Для контейнера с внутренним reverse proxy задайте соответствующий `API_BIND_ADDRESS`. Внешний HTTPS origin должен совпадать с `APP_ORIGIN`. Публичная и приватная медиатеки используют разные бакеты. Для приватного разрешите доступ только сервисной учётной записи, включите блокировку публичного доступа у провайдера.

## Комплект резервной копии

Остановите импорт и изменение или удаление медиа на время снимка. Нужны PostgreSQL, обычный бакет и бакет с суффиксом `-private`. Для повторного импорта отдельно сохраните исходный снимок, нормализованный пакет и хэши. Храните комплект вне Git в каталоге с ограниченным доступом. Настройки и ключи для восстановления храните отдельно.

Пример для локального Docker Compose и стандартных имён сервисов. Файл формата pg_dump custom передаётся через docker cp без перекодировки PowerShell.

```powershell
$stamp = Get-Date -Format yyyyMMdd-HHmmss
$backup = Join-Path $env:LOCALAPPDATA "SkyTech\backup-$stamp"
New-Item -ItemType Directory -Path $backup | Out-Null
$pg = docker compose -f docker/compose.dev.yml ps -q postgres
$store = docker compose -f docker/compose.dev.yml ps -q minio
docker exec $pg pg_dump -U skytech -d skytech -Fc -f "/tmp/$stamp.dump"
if ($LASTEXITCODE) { throw 'pg_dump failed' }
docker cp "${pg}:/tmp/$stamp.dump" "$backup\skytech.dump"
docker exec $store sh -c 'mc alias set backup http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null'
docker exec $store mc mirror --quiet backup/skytech-media "/tmp/$stamp/public"
if ($LASTEXITCODE) { throw 'public bucket backup failed' }
docker exec $store mc mirror --quiet backup/skytech-media-private "/tmp/$stamp/private"
if ($LASTEXITCODE) { throw 'private bucket backup failed' }
docker cp "${store}:/tmp/$stamp" "$backup\objects"
Get-FileHash "$backup\skytech.dump" | Format-List
```

## Восстановление в изолированное окружение

При проверке переноса исходный и итоговый дампы были восстановлены в новые базы. Восстановление 264 приватных объектов через новый бакет проверено чтением и сравнением файлов с локальным комплектом. [Результаты](TEST_REPORT.md).

1. Создайте **новую пустую** БД и два **новых** бакета. Используйте отдельную конфигурацию API. Оставьте исходный комплект доступным для проверки.
2. Скопируйте дамп в контейнер и вызовите `pg_restore --exit-on-error`. Пример для локального PostgreSQL:

```powershell
$target = 'skytech_restore_' + (Get-Date -Format yyyyMMddHHmmss)
docker exec $pg createdb -U skytech $target
if ($LASTEXITCODE) { throw 'Нужна новая пустая база' }
docker cp "$backup\skytech.dump" "${pg}:/tmp/$target.dump"
docker exec $pg pg_restore --exit-on-error -U skytech -d $target "/tmp/$target.dump"
if ($LASTEXITCODE) { throw 'Restore failed' }
```

3. Скопируйте каталоги `objects/public` и `objects/private` в новые бакеты через `mc mirror`. Для приватного бакета проверьте запрет анонимного GET. Для локального восстановления можно использовать `docker cp` в новый временный каталог контейнера MinIO и тот же `mc`.
4. Сравните SHA-256 каждого восстановленного оригинала с именем ключа. Проверьте сумму записей и связность ревизий. Укажите восстановленные БД и бакеты в изолированной конфигурации, проверьте публичную статью, вход, закрытый урок и скачивание.
5. Переключение рабочего окружения выполняйте после проверки восстановленного комплекта. При возврате версии приложения учитывайте совместимость миграций. Для восстановления исторического состояния используйте согласованные БД и файлы одного снимка.
