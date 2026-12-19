# SPA Decision Log

Status vocabulary:
- **Confirmed**: approved or already decided.
- **Proposed**: a recommended position that still requires written approval.
- **Open**: unresolved and potentially blocking affected work.

| ID | Decision | Status | Position |
|---|---|---|---|
| DEC-01 | Scheduling approach | **Confirmed** | Manual plotting with automatic calculations and validation. Automatic generation is deferred. |
| DEC-02 | Scope | **Confirmed** | One school and one Campus Director. Multi-campus support and schedule versioning are out of scope. |
| DEC-03 | Terminology | **Confirmed** | Screens say "Curriculums". Day or Night is called "class type". |
| DEC-04 | Combined classes | **Confirmed** | Combined classes are allowed only through an authorized shared teaching session. Separate curriculums remain independent scheduling units: a shared room or teacher does not by itself authorize a combined session, and independent overlapping bookings remain conflicts. |
| DEC-05 | Day and night hours | **Confirmed / Open** | Day classes operate from 07:00 to 19:00. Night classes operate from 16:00 to 21:00. Weekend-specific hours remain open. |
| DEC-06 | Contact hours and teachers | **Confirmed** | 1 LEC unit = 1 hour per week and 1 LAB unit = 3 hours per week. LEC and LAB of the same subject may be handled by different instructors. |
| DEC-07 | Public visibility | **Confirmed** | LAN visitors may view published curriculum and teacher schedules without accounts. Management and draft pages remain protected; school authorization remains required before LAN deployment. |
| DEC-08 | Official output | **Confirmed** | The teacher-approved Program by Section reference is `docs/references/BIT-CompTech-1A.pdf`. Output is Legal 8.5 x 14 inches in portrait, with CTU and Bagong Pilipinas marks, LEC/LAB labels, merged schedule meetings, right signatory rail, subject summary and footer. Final institutional printed sign-off remains in P7. |
| DEC-09 | School policies | **Proposed / provisional** | Lunch break is 12:00 to 13:00. Five consecutive teaching hours are allowed. No maximum individual class duration has been confirmed. No midyear term is proposed. Room capacity must remain within safe occupancy limits. Final written confirmation is pending. |
| DEC-10 | Import | **Confirmed** | PE and PATHFit subjects are distinct subjects with independent codes, titles, units and scheduling records. Import remains limited to the `Subjectcodes` sheet. Existing 98 workbook records are preserved; no missing PATHFit records are invented. |
| DEC-11 | Published edits | **Confirmed** | Edit in place. A save that causes a conflict is refused. An incomplete edit returns a curriculum to Draft and removes it from the public view. Complete edits show on the homepage at once. |
| DEC-12 | Stack | **Confirmed** | Django, Django REST Framework, MySQL and React. React with TypeScript is optional. P1-01 will check and pin versions. |
| DEC-13 | PDF engine | **Confirmed** | P5-03 uses the browser HTML/CSS print/save-PDF path. It is served from the application and printed through the browser on the real operating system; no additional PDF package is required for P5. |
| DEC-14 | Deadline | **Confirmed / Open** | Project completion is required before the start of the second semester. The exact completion date remains open. |

## Owner-Authorized P0 Reference and Deferral Reconciliation

### Collected official image assets

The following original files were copied into `docs/references/images` without modification:

| File | Destination | SHA-256 | Verification |
|---|---|---|---|
| `ctu_logo.png` | `docs/references/images/ctu_logo.png` | `F09E427314DDD542153E0D442CF89644C10F3E21CC63DACEFACF0D78E748DFC3` | Identical to source |
| `CtuGinatilan.jpg` | `docs/references/images/CtuGinatilan.jpg` | `5C3984F5949C7F96AAC9EF00459421601F49A1BB721ACDB79498DA9E9BB62018` | Identical to source |
| `report_footer.png` | `docs/references/images/report_footer.png` | `577755261D2D05A7E22182308D1C597F1BAE30008D8048C2C5AD07870BE500C3` | Identical to source |

These copies satisfy the currently available logo/footer reference collection. They do not verify the latest official PDF layout or authorize a signatory.

## Session 1 Environment Baseline

Inspected without installing or changing anything:

- Python: 3.13.7
- Django: 6.1.2
- Django REST Framework: 3.18.3
- Node.js: 26.14.0
- npm: 11.21.3
- VS Code: 1.150.0
- MySQL Server: 8.4.13
- MySQL services: `MySQL84` is running; `MYSQL80` is stopped
- `mysqlclient`: 2.3.0

Missing or noteworthy:
- `mysql` is not available on `PATH`, although MySQL 8.4.13 is installed at `C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe`.
- `mysql-connector-python` is not installed.

## P0 reconciliation at P7 review

| Task | Confirmed evidence | Still open |
| --- | --- | --- |
| P0-01 | DEC-05 Day 07:00-19:00 and Night 16:00-21:00, DEC-08 Legal portrait, DEC-10 independent PE and PATHFit records, DEC-13 browser print. | Weekend hours, exact deadline before second semester, any official expansion of SPA and final DEC-09 confirmation. |
| P0-02 | The reconciled SRS, ERD and test matrix preserve UC-01 to UC-10 and TC-01 to TC-57. The protected original is the 17 December draft. | Apply the final answers to the analysis and obtain version 1 approval. The source has not been overwritten. |
| P0-03 | The protected BIT-CompTech-1A reference, corrected print files, CTU and Bagong Pilipinas marks, footer and Subjectcodes workbook were located. The authorized sheet contains 98 data rows. | Confirm current authorized individuals and positions for Prepared by, Certified True & Correct and Approved. Sample names and signatures are not authority. |

### Questions for institutional confirmation

1. What hours apply on Saturdays and Sundays for each class type?
2. Confirm or correct the proposed noon to 13:00 lunch break, allowance for five consecutive teaching hours, no midyear term and occupancy-based room limits. Is there a maximum duration for one meeting?
3. What is the exact deadline before the second semester? Does SPA have an official expansion?
4. Which names and titles are currently authorized for each role, or who maintains that information privately?

No complete P0 task was closed solely on partial evidence. Paper size and the browser print engine require no further decision.

## P1 Preparation Readiness

No technical blocker prevents P1 preparation:
- Python 3.13.7 is installed.
- Node.js 26.14.0 and npm 11.21.3 are installed.
- MySQL 8.4.13 is installed and `MySQL84` is running.
- The approved stack is Django, Django REST Framework, MySQL and React.
- P1 implementation remains pending owner approval and is not started by this P0 preparation.

P1 task readiness:
- P1-01: ready to initialize the repository, pin versions and document setup.
- P1-02: ready after P1-01 for migrations and synthetic seed data.
- P1-03: ready after P1-02 for director authentication and API separation.
- P1-04: ready after P1-03 for the React shell and academic-year/semester management.

## P1 Implementation Status

P1 corrective implementation is verified and complete.

Verified results:
- Django system check passed.
- No missing migrations.
- 9 Django P1 tests passed on MySQL.
- 2 Vitest frontend tests passed.
- Frontend lint passed.
- Frontend build passed.
- Public endpoints returned 200.
- Unauthenticated management access returned 403.
- Director login, management status and logout were runtime-verified.
- School-year format and consecutive-year validation were runtime-verified.
- A dedicated `spa_app` MySQL account was restricted to `spa_dev` and `spa_test`; existing MySQL services and accounts were untouched.

## DB-01 to DB-06 Isolation Status

- A full logical/physical backup decision has not replaced or modified the isolated instance.
- A pre-rebuild copy of the SPA MySQL data directory is stored outside the repository with a SHA-256 manifest.
- Root cause under inspection: MySQL 8.4.13 cannot reopen the initialized isolated instance because existing `undo_001`/`undo_002` tablespaces are reported as already existing.
- No manual InnoDB undo-file deletion has been performed.
- No existing MySQL 8.0 or MySQL 8.4 service/account or unrelated database has been modified.
- Rebuild or replacement of the isolated SPA instance requires separate owner approval.
- `spa_app` remains restricted to `spa_dev` and `spa_test`; passwordless isolated root remains a remaining risk until an SPA-only administrator account is created or approved.

## DB Rebuild Investigation

- The original 187-file SPA data directory matches a protected backup with zero hash mismatches.
- A clean replacement with MySQL 8.4.13 failed to restart on the first start with `MY-013039`: it could not create `undo_001` because that tablespace already existed.
- A clean replacement configured with a separate undo directory reproduced the same `MY-013039` failure.
- No original database file or existing MySQL service/account was modified.
- The approved replacement is now the official `mysql:8.4` Docker image; it is separate from the existing native MySQL services.

## DB-01 through DB-06 Verification

- Root cause: MySQL 8.4.13 native replacement instances failed first restart with `MY-013039` because `undo_001`/`undo_002` were reported as already existing. Official MySQL 8.4.13.1 documentation states that two default undo tablespaces are created at initialization in the data directory when `innodb_undo_directory` is undefined.
- Docker Desktop was available but initially stopped; the Docker engine was started, and the official `mysql:8.4` image digest `sha256:2eefa37102820b382a2655dd5f0d3c237dc9e7101881cf8606f0552b134676ac` was pulled.
- The container is `spa-mysql84`, on host `127.0.0.1:3307`, using the official MySQL 8.4.13.1 server image.
- Original data remains at `backend/.mysql-data` and is not deleted or replaced.
- A protected pre-rebuild backup contains 187 source-backed files with zero SHA-256 mismatches.
- A dedicated logical backup was created under `backups/logical/`.
- Logical backup: `backups/logical/spa-backup-20261218-183404.sql`.
- Docker image digest: `sha256:2eefa37102820b382a2655dd5f0d3c237dc9e7101881cf8606f0552b134676ac`.
- Official native package archive SHA-256: `B96B13299BD0E74DEAF543AE77D7AEA5DAC57BFAE24AE30902D8899912A43382`.
- `root` is password-protected inside the SPA container. `spa_admin` is restricted to `spa_dev`, `spa_test` and `SHUTDOWN`; `spa_app` is limited to DML, temporary tables, lock tables and execute on `spa_dev` and `spa_test`.
- Three documented graceful shutdown/start cycles were verified; no `MY-013039` recurrence occurred. Each restart preserved one `core_schoolyear` record.
- `CHECK TABLE` returned `OK` for the checked `spa_dev` tables.
- `spa_test` contains no tables and is isolated from `spa_dev`.
- Migration consistency passed with no missing migrations.

## P2 Implementation Status

- P2-01: Passed. Teacher add, edit and deactivate endpoints and UI are implemented.
- P2-02: Passed. Room and subject CRUD, duplicate validation, deactivation and LEC/LAB hour calculations are implemented.
- P2-03: Passed for flexible subject import. It supports CSV/XLSX, Excel worksheet selection, header detection, manual mapping, unmapped-column exclusion, template download, preview/calculated hours, duplicate detection and atomic confirmation. PE and PATHFit remain distinct. All 98 source records are preserved and missing PATHFit records are not invented. Eight targeted importer tests passed.
- P2-04: Passed for configurable structure. Class types, header text, logo fields and signatory records are implemented. Institutional names/positions and the approved paper/template remain deferred.

P2 verified test count: 7 P2 tests; 16 P1+P2 tests total.

## P3 Implementation Status

- P3-01: Passed. Curriculum records are scoped by semester and require adviser, class type and class identity fields.
- P3-02: Passed. Subject selection copies subject code/title and LEC/LAB units/hours; master edits do not change old curriculum snapshots.
- P3-03: Passed. Curriculum totals, preparation count and LEC/LAB remaining-hour summaries are implemented.
- P3 target tests: 4 passed.

## P4 Implementation Status

- P4-01: Passed. Server validation calculates end time, enforces class-type ranges, remaining LEC/LAB hours and teacher/room/curriculum overlaps.
- P4-02: Passed. The React scheduling panel provides Monday-Sunday day selection, start time, duration and meeting listing.
- P4-03: Passed. Add/edit/remove and authorized shared teaching sessions are enforced in transactions with row locking.
- P4 targeted tests: 5 passed.

## P5 Implementation Status

- P5-01: Passed. Publish requires exact complete LEC/LAB scheduled hours; published curricula return to Draft when edits remove required hours.
- P5-02: Passed. Public curricula and teacher schedules expose only Published records; public curriculum search and term filtering are available.
- P5-03: Passed implementation verification. The approved reference layout is reproduced in a browser-print HTML/CSS view using Legal portrait paper, dynamic database data, CTU and Bagong Pilipinas assets, merged schedule cells, LEC/LAB labels, right signatory rail, subject totals and footer.
- P5-04: Passed synthetic visual verification for one Day and one Night one-page sample. Final institutional printed sign-off remains reserved for P7.
- PDF-01/PDF-02 targeted acceptance: 2 PDF tests passed.
- P3 frontend test/lint/build: passed.

## P5-S checkpoint, 19 December 2026

The owner approved creation and retention of spa_test on spa-mysql84 and application of core 0005 to spa_dev after focused tests passed. The pending migration was reconciled with MySQL's case-insensitive default by using utf8mb4_bin for status. All nine tests passed before migration. Both existing curricula retained blank signatory snapshots. Legacy Signatory, Meeting and CurriculumSubject rows were compared before and after and were identical.

Use separate Maker, Checker and Approver history and editable defaults. Serialize creation on the single director row. Keep schedule display values independent of future selections and legacy settings. The corrected design and existing project logos remain in use. On 19 December 2026 the owner approved both revised samples, P5-S08 and the full P5 phase. No additional P5 tests are required.

Published curricula 5 and 6 exceed copied LEC allowances. Direct ORM inserts bypass API validation, but the available records do not establish the insertion path. No historical correction was authorized or made.

## P6 implementation authorization and review, 19 December 2026

The owner approved P6-01 through P6-03, development benchmarks of 2 seconds each for public home, director dashboard and curriculum load, 1 second for a meeting write and 5 seconds for PDF preparation, and creation of spa_restore_test on spa-mysql84. Each full regression suite ran once. Only the affected browser test was repeated after fixing its Enter event.

The recovery destination is fixed. The original development data, existing grants and historical overages were preserved. The temporary fixture comparison covers histories that are absent from spa_dev. The populated recovery database remains isolated. See [operations](../P6_Operations.md) and [measurements](../testing/Test_Matrix.md).

Security changes require a configured Django secret, default debug off, make HTTPS settings configurable, restrict import error details and validate malformed filters and meeting durations. The current workstation remains in local development mode. The owner has not authorized school installation. HSTS remains deferred until HTTPS readiness is established. Report sign-in latency separately from authenticated dashboard loading.

P6 closure alone did not authorize P7 or deployment.

### Python dependency review

The initial PyPI version checks reported 11 Django entries for 6.1.2 and two aliases for one python-dotenv issue in 1.2.1. This is a package-level finding. The review did not attempt exploitation or establish that each advisory affects SPA. Relevant review areas include multipart uploads, cache behavior and the Django admin. See the [Django 6.1.3](https://docs.djangoproject.com/en/6.1/releases/6.1.3/) and [6.1.4 changes](https://docs.djangoproject.com/en/6.1/releases/6.1.4/) and the [python-dotenv advisory](https://github.com/theskumar/python-dotenv/security/advisories/GHSA-mf9w-mj56-hr94).

The owner authorized local updates to Django 6.1.4 and python-dotenv 1.2.4. Only those two packages changed in backend/.venv and backend/requirements.txt. The repeat advisories scan was clear and the dependency finding is closed. HSTS remains deferred until administrator confirmation of HTTPS.

### P6 owner acceptance, 19 December 2026

The owner approved and closed P6-01, P6-02 and P6-03 using existing results. No additional P6 testing was required. The owner accepted the deferral of HSTS (Django security.W004) until the school administrator confirms HTTPS readiness. No HSTS setting was changed. This closes P6 only. P7 planning is authorized, with implementation and release decisions remaining separate.

## P7 local acceptance candidate, 19 December 2026

The owner authorized P7-01, P7-02, a single rehearsal on existing spa_test, explicit semester selection, a separate teacher print design, local ZIP packaging and P0 reconciliation. No approval for deployment, external distribution, Git commit or push was given.

The public selector starts with the most recent published year and term. The Campus Director must select a term explicitly. The teacher proposal uses a chronological Legal portrait table with the existing campus header, images and footer. It has no copied signature or new approval chain. No section design file was changed.

See [evidence](../release/Acceptance.md). Local automation does not constitute a director signature, institutional print approval or LAN validation. Keep P7 open pending those applicable human decisions. HSTS remains deferred. Historical LEC overages remain unchanged.
