# P6 operations and LAN rollback

The owner closed P6 on 19 December 2026 and accepted the deferral of HSTS (security.W004) until the administrator confirms HTTPS readiness. These are instructions for an authorized operator. No school host, network, certificate, firewall or service was changed. School changes require written administrator authorization. Dependency installation and database creation require explicit owner approval.

## Local backup

From the repository root on the approved Windows workstation, check that spa-mysql84 is running and that backend/.env contains the local SPA admin credentials. Keep credentials and dumps out of Git, console transcripts and web roots. Restrict access to backups and the restored copy just as for the development database. The application account does not need additional privileges.

```powershell
$file = .\scripts\backup-spa-mysql.ps1
Get-FileHash -Algorithm SHA256 -LiteralPath $file
```

The wrapper uses backend/.venv and scripts/spa_backup.py. A single-transaction MySQL dump includes schema and ordered data from spa_dev only, without database selection or DROP TABLE directives. The script writes UTF-8 bytes and a SHA-256 sidecar under backups/logical. Preserve the pair. This is an application table backup. It excludes accounts, grants, host configuration, secrets and filesystem assets. The verified schema has 26 base tables and no triggers, stored routines or events. Review coverage before using it after schema changes. Avoid concurrent schema changes. Keep required local assets separately under access control. Older mixed-schema backups must not be used for this rehearsal.

## OPS-01 recovery rehearsal

The only restore destination is spa_restore_test on spa-mysql84. The verified target is currently populated. Do not clear, reset or replace it. A repeat rehearsal requires an empty target and separate authorization for any cleanup. No permission changes are required. The Docker operator uses the existing container-local privileged account only for the isolated recovery and comparison.

```powershell
.\backend\.venv\Scripts\python.exe scripts\spa_backup.py verify-restore $file
```

Use only a fresh backup while writes are paused. The command verifies its checksum and byte equality to a new ordered source dump before allowing execution. It refuses a populated destination and compares a new dump of the restored schema and data with the saved bytes. If a check fails, stop and preserve the target and backup for diagnosis. A source change requires a new backup for this comparison. This command cannot perform a historical or disaster restore when the source is unavailable or changed. A historical restore requires a separately reviewed recovery plan. Never redirect the dump to spa_dev or another database.

The explicit signed recovery test uses disposable spa_test data. Only the three role tables and curriculum rows are exported in memory. Temporary copies in spa_restore_test disappear on disconnect. The test checks linked IDs, latest status, names, positions and copied fields against both synthetic schedules without assigning anyone to historical rows.

## Authorized LAN installation plan

1. Obtain written scope from the school administrator, including the approved LAN address, port, HTTPS endpoint, access restrictions and rollback contact. Confirm release and dependency approval before installation. Keep a record of the previous application version and configuration.
2. Prepare a private application directory. Keep the environment file, source, database, exports, private reference PDFs and backups outside the public document root. Retain the three program-by-section design files under docs/references/pdf-design, the CTU, Bagong Pilipinas and footer images under docs/references/images, and backend/core/program-print.css. The reference directory is ignored by Git. Verify those files explicitly.
3. Prepare the approved Python environment from backend/requirements.txt and the frontend from its lockfile. Build the React production assets. Serve only the built frontend and approved static files. Route /api/ to the Django WSGI application under an administrator-approved production service on the same origin. Keep development servers, database ports and debugging interfaces private. Restrict administrative interfaces and disable public caching of authenticated responses.
4. Set a private, unique DJANGO_SECRET_KEY, DJANGO_DEBUG=0, DJANGO_ALLOWED_HOSTS to approved hostnames only, and CORS_ALLOWED_ORIGINS empty for same-origin operation. Use the existing restricted application database credentials. Never use the migration or recovery account for application traffic. Keep test and development connections separate.
5. Confirm HTTPS and correct request scheme handling before enabling DJANGO_HTTPS=1. Verify redirects and secure session and CSRF cookies. HSTS remains an administrator decision after HTTPS has been validated. Login throttling uses a process-local cache. Review worker topology before relying on it across processes.
6. Run the Django deployment check with the intended configuration, review migration plans and take a verified backup before changes. Obtain approval for schema changes. No P6 migration is required. Confirm the approved application can access the correct schema.
7. During an authorized LAN rehearsal, verify published pages, teacher views, keyboard access, sign-in and logout, draft and management denials, asset loading, print layout and administrator-confirmed network isolation. Record OPS-02 separately. Local Chrome tests provide no evidence of school LAN reachability.

## Rollback

- Stop the rollout for a failed access check, missing assets, wrong database, redirect loop, broken scheduling or data mismatch. Suspend writes and preserve logs without credentials.
- Restore the prior approved application build, environment and service routing. Confirm schema compatibility before returning traffic. P6 requires no database reversal. Never replay a backup into spa_dev.
- If schema or data recovery is needed, keep the service isolated and escalate to the owner and administrator with the verified backup details. Do not run destructive SQL or reverse migrations automatically.
- Recheck the prior version's public and director access and record the operator, time, result and remaining issues before reopening the service.

See the [Django deployment checklist](https://docs.djangoproject.com/en/6.1/howto/deployment/checklist/) and [MySQL dump documentation](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html).
