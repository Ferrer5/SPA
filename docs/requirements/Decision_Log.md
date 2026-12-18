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

## P0-01 Outstanding Questions

The following questions remain outstanding for the professor:

1. What are the approved weekend-specific class hours?
3. What paper size must the official PDF use?
4. What is the exact project completion date before the start of the second semester?
5. What does SPA stand for, if anything?
6. May the provisional DEC-09 answers become final: 12:00 to 13:00 lunch break, five consecutive teaching hours allowed, no midyear term, and flexible room capacity within safe occupancy limits? No maximum individual class duration has been confirmed.

## P0 Blocking and Non-Blocking Requirements

Blocking P0-03/P0 gate requirements:
- Latest approved official Program by Section PDF.
- Signatory names and positions.
- Weekend-specific approved hours.
- Final DEC-09 written confirmation.
- Official PDF paper size.
- Exact project completion date.

Non-blocking requirements:
- PDF engine selection is deferred to P5-03.
- Weekend-specific hours are deferred to P4 scheduling implementation.
- Final DEC-09 policy confirmation is deferred until P4/P5 policy implementation as applicable.
- Official PDF paper size and latest official template/signatory details are deferred to P5 and P7.
- The meaning of SPA does not affect implementation.
- School authorization for public LAN deployment is a release and infrastructure requirement, not an application-code blocker.

## P0 Gate Status

P0-01 remains open only for final policy answers deferred under owner authorization.
P0-02 is reconciled for the approved and provisional decisions while preserving UC-01 to UC-10 and TC-01 to TC-57.
P0-03 is partially satisfied: the available university logos and footer image are collected and verified. The latest official PDF and signatory names/positions remain unverified and deferred.

No unresolved policy or reference item is recorded as satisfied merely by deferral.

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
