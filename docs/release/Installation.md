# Installation and configuration

## Before installation

Obtain owner approval for the release, dependency installation and any new database. Obtain written school administrator authorization before any host, network, certificate, firewall or service change. Record the approved host, URL, HTTPS endpoint, service account, database, rollback contact and maintenance window. Review outstanding decisions in [Acceptance](Acceptance.md).

The verified workstation used Windows, Python 3.13.7, MySQL 8.4.13 with InnoDB and utf8mb4, Django 6.1.4 and Chrome 158. These are development observations. The target administrator selects the production WSGI or ASGI host and HTTPS service. They are not bundled. The compiled frontend needs no Node installation.

## Prepare a private release directory

1. Verify the ZIP and extract to a new private directory. Keep the previous application and its configuration intact. Preserve the layout including docs/references/images and docs/references/pdf-design. Do not expose the archive or its parent folder via the web service.
2. After installation approval, prepare a separate Python environment and install the pinned application dependencies. From the extracted root on Windows, run the following only on an approved host.

```powershell
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\backend\.venv\Scripts\python.exe -m pip check
```

3. Copy backend/.env.example to backend/.env only for a new configuration. Fill all required blanks privately. Generate a unique secret using an approved secret manager. Use the designated application database and restricted account. Keep administrative credentials separate. Set explicit allowed hosts, with no scheme or port. Keep debug off. Leave cross-origin access empty for same-origin service. Confirm HTTPS and trusted request scheme handling before enabling the HTTPS switch. The secure template assumes HTTPS. HSTS is deferred until administrator confirmation. Never point tests at application data.
4. Prepare the administrator-approved database using the approved migration account. Verify a backup and confirm the target before reviewing migrations. If an existing database is provided, do not recreate it. Run the following review commands in the configured environment.

```powershell
.\backend\.venv\Scripts\python.exe backend\manage.py check --deploy
.\backend\.venv\Scripts\python.exe backend\manage.py migrate --plan
```

5. Review every warning and the core migration chain 0001 through 0016. **Back up the existing database and verify the backup before migrating.** Migration 0014 supports teaching teams and 0015 adds the optional default room. Migration 0016 separates old groups, keeps existing publication states and retains verified approvals for instructor time only. Check old room conflicts before use. Restore the verified backup to roll back the data migration. Migration 0013 deletes the department table and the links from programs to departments. It preserves program IDs, codes, titles and curriculum links. Restoring department data requires the pre-upgrade backup. Install the pinned Pillow dependency from the requirements file before migrating. Migration 0012 preserves earlier sections and imports the latest role assignments without authorizing any signatures. Check all three roles in School Settings. The database and its backups can now contain private signature images. Verify official personnel before creating a real section. With explicit authorization for the target and migration plan, run the approved migrations. On a new installation only, provision the single Campus Director through the interactive createsuperuser command. An existing director must be reused. Use approved credentials and enter the director's name in the authorized profile if available. The schedule form permits manual entry. Revert to restricted runtime database access after setup.

```powershell
.\backend\.venv\Scripts\python.exe backend\manage.py migrate
.\backend\.venv\Scripts\python.exe backend\manage.py createsuperuser
```

## Optional private frontend rebuild

The compiled site is in frontend. The sibling frontend-source directory contains the React source, package.json, package-lock.json and Vite configuration. With separate approval and a compatible Node installation, run npm ci followed by npm run build inside frontend-source. Review its dist directory separately. Never publish frontend-source. The development proxy is for local use only.

## Serve and verify

Serve the frontend directory as the site root with index.html and /assets/. Forward /api/ including print URLs to config.wsgi:application or config.asgi:application with backend as the Python working directory. Keep the browser and API on one HTTPS origin. Preserve host and scheme, protect sessions and CSRF cookies, and disable shared caching of schedule responses. Use the administrator's private static and media handling if required. The application does not require public Django admin access. Do not expose a development server, database port, configuration, source or backup directory.

Use the administrator's service controls. Confirm published access, director login, logout, draft denial, semester selection and both print layouts. Network isolation and OPS-02 must be verified on authorized school devices. Refer to [Operations](Operations.md) if any check fails.
