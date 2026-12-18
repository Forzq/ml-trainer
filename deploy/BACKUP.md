# Резервные копии Mockroom на Windows

Задача `Mockroom VPS backup` запускается при входе в Windows и повторно проверяет необходимость копирования раз в час. Если предыдущая проверенная копия младше 23 часов, задача завершается без новой выгрузки. Когда ПК выключен, копирование возобновляется после входа в Windows и установления SSH-соединения.

Архивы хранятся в `D:\Mockroom-Backups`. В каждом архиве есть `beta.sqlite3` с аккаунтами, параметрами доступа и профилями, `history.sqlite3` с тренировками и ответами, а также исходники запущенной версии в `release/`. Прогресс рассчитывается из сохранённых ответов. SQLite создаёт снимки онлайн. Windows проверяет целостность обеих баз и архива перед сохранением. [SQLite Online Backup API](https://www.sqlite.org/backup.html)

Скрипт передаёт архив по SSH на ПК. В архив входят исходники и метаданные сборки. Ключи из `.env`, закрытый ключ SSH и образ Docker в него не входят. Индекс Qdrant пересоздаётся из банка вопросов. Старые архивы сохраняются.

## Ручная проверка

```powershell
Get-ScheduledTaskInfo -TaskName 'Mockroom VPS backup'
Get-Content 'D:\Mockroom-Backups\backup.log' -Tail 10
```

Для внеплановой копии запусти установленный скрипт с параметром `--now`.

```powershell
& 'C:\Program Files\Python314\python.exe' 'D:\Mockroom-Backups\tools\pull-beta.py' --destination 'D:\Mockroom-Backups' --now
```

После переустановки Windows восстанови доступ по SSH, затем запусти [Install-MockroomBackup.ps1](../scripts/backup/Install-MockroomBackup.ps1). Параметр `-Destination` позволяет выбрать одноимённую папку на диске F.

## Восстановление на другом VPS

1. Перенеси выбранный архив по SSH в закрытый каталог и распакуй его. В `manifest.json` указан ID сохранённой сборки.
2. Возьми `compose.beta.yaml`, `deploy/Caddyfile` и `.dockerignore` из репозитория и помести их в соответствующие места внутри распакованного `release/`. Подготовь серверный `.env` по `.env.example` и настрой DNS для нового VPS.
3. Из каталога `release/` собери образ. Если на этом VPS уже работает Mockroom, сначала сохрани копию его текущих данных и останови контейнер `trainer`. Восстановление перезаписывает обе базы в выбранном томе.

```bash
docker compose -f compose.beta.yaml build trainer
docker compose -f compose.beta.yaml stop trainer
docker compose -f compose.beta.yaml run --rm --no-deps --user 0 \
  -v "$(realpath ../data):/restore:ro" --entrypoint sh trainer -ec '
    install -o appuser -g appuser -m 600 /restore/beta.sqlite3 /opt/ml-trainer/data/beta.sqlite3
    install -o appuser -g appuser -m 600 /restore/history.sqlite3 /opt/ml-trainer/data/history.sqlite3
  '
docker compose -f compose.beta.yaml --profile edge up -d
```

Команда рассчитана на новый том. Если том использовался ранее или есть файлы журналов SQLite, восстанови данные в отдельный пустой том. После запуска проверь `/api/health`, вход существующим аккаунтом и его историю.
