# SPA

SPA is a LAN-based academic scheduling application for Cebu Technological University, Argao Campus - Ginatilan Extension.

See `docs/SPA_Development_Roadmap.md` for the approved planning baseline and execution gates.

## P7 local review

Open the [release guides](docs/release/README.md), [teacher sample](docs/testing/pdf-samples/teacher-p7.pdf), [section sample](docs/testing/pdf-samples/section-p7.pdf) and [acceptance record](docs/release/Acceptance.md). The review ZIP is local and ignored by Git. It contains only runtime files, a blank configuration example and selected documentation. It excludes workbooks, private PDFs, sample outputs and local test tools.

To reproduce the candidate with the existing dependencies and approved local artwork, build into an empty staging folder and run the allowlist packager from the project root. This replaces the local review ZIP and checksum. Preserve a prior approved copy separately first.

```powershell
Push-Location frontend
try {
    .\node_modules\.bin\vite.cmd build --outDir ../backend/.venv/p7-release
    if ($LASTEXITCODE -ne 0) { throw "Build failed" }
} finally {
    Pop-Location
}
.\backend\.venv\Scripts\python.exe scripts\package_review.py
```

## P1 local setup

Backend:

```powershell
cd backend
python -m venv .venv
.\\.venv\\Scripts\\python.exe -m pip install -r requirements.txt
copy .env.example .env
.\\.venv\\Scripts\\python.exe manage.py migrate
.\\.venv\\Scripts\\python.exe manage.py seed_p1
.\\.venv\\Scripts\\python.exe manage.py runserver 127.0.0.1:8101
```

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

The P1 development database is MySQL 8.4. The test suite uses `spa_test`. Secrets are stored in `backend/.env`, which is excluded from Git.

### SPA MySQL account isolation

P1 uses an isolated SPA MySQL instance on port 3307. Create a dedicated account for the SPA application; do not grant it access to MySQL 8.0, unrelated databases or administrative privileges.

Example least-privilege setup (run only against the SPA instance):

```sql
CREATE USER 'spa_app'@'127.0.0.1' IDENTIFIED BY '<long-random-password>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES,
      CREATE TEMPORARY TABLES, LOCK TABLES, EXECUTE
      ON spa_dev.* TO 'spa_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES,
      CREATE TEMPORARY TABLES, LOCK TABLES, EXECUTE
      ON spa_test.* TO 'spa_app'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Set `MYSQL_USER=spa_app` and `MYSQL_PASSWORD=<long-random-password>` in `backend/.env`. The existing MySQL 8.0/8.4 services and existing accounts are not changed by the application setup.

### SPA database corrective status

The approved SPA MySQL 8.4 environment runs as the `spa-mysql84` Docker container on host `127.0.0.1:3307`. The original native data directory and protected pre-rebuild backup are preserved unchanged. Startup, shutdown and logical backup scripts are in `scripts/`.

```powershell
.\scripts\start-spa-mysql.ps1
.\scripts\shutdown-spa-mysql.ps1
.\scripts\backup-spa-mysql.ps1
```

The backup script now captures only spa_dev. See [P6 backup verification, LAN preparation and rollback](docs/P6_Operations.md) before running recovery.

### P2 management API

P2 management endpoints are under `/api/management/`:

- `/teachers/` and `/teachers/<id>/`
- `/rooms/` and `/rooms/<id>/`
- `/subjects/` and `/subjects/<id>/`
- `/class-types/` and `/class-types/<id>/`
- `/signatories/` and `/signatories/<id>/`
- `/settings/`
- `/import/subjectcodes/preview/`
- `/import/subjectcodes/confirm/`

All management routes require the authorized Campus Director session. The subject importer accepts CSV and XLSX files, offers worksheet selection and column mapping, downloads a standard template, previews calculated hours and rejects invalid or duplicate imports atomically.
