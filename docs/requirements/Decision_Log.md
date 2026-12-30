# SPA Decision Log

Status vocabulary:
- **Confirmed**: approved or already decided.
- **Proposed**: a recommended position that still requires written approval.
- **Open**: unresolved and potentially blocking affected work.

| ID | Decision | Status | Position |
|---|---|---|---|
| DEC-01 | Scheduling approach | **Confirmed** | Manual plotting with automatic calculations and validation. Automatic generation is deferred. |
| DEC-02 | Scope | **Confirmed** | One school and one Campus Director. Multi-campus support and schedule versioning are out of scope. |
| DEC-03 | Terminology | **Confirmed** | The Director workspace uses “Curriculums” and “class type”. The public homepage uses “Curriculum”, “Teachers” and “Shift”. |
| DEC-04 | Shared teaching | **Confirmed** | A combined class uses one room. A rotating instructor uses distinct rooms. Only explicit Director authorization of an exact shared interval permits an instructor overlap across participating sections. |
| DEC-05 | Day and night hours | **Confirmed** | Day runs from 07:00 to 19:00 and Night from 16:00 to 21:00 every day, Monday through Sunday. |
| DEC-06 | Contact hours and teachers | **Confirmed** | 1 LEC unit = 1 hour per week and 1 LAB unit = 3 hours per week. LEC and LAB of the same subject may be handled by different instructors. |
| DEC-07 | Public visibility | **Confirmed** | LAN visitors may view published curriculum and teacher schedules without accounts. Management and draft pages remain protected; school authorization remains required before LAN deployment. |
| DEC-08 | Official output | **Confirmed** | The teacher-approved Program by Section reference is `docs/references/BIT-CompTech-1A.pdf`. Output is Legal 8.5 x 14 inches in portrait, with CTU and Bagong Pilipinas marks, LEC/LAB labels, merged schedule meetings, right signatory rail, subject summary and footer. The owner approved the PDF designs at P7 closure. No separate physical sign-off is recorded. |
| DEC-09 | School policies | **Confirmed** | No class may overlap lunch from 12:00 to 13:00. Five consecutive teaching hours are allowed. There is no midyear semester. Room capacity remains flexible. There is no additional fixed maximum per meeting. Every individual, Combined Class and Rotating Instructor meeting must last at least 30 whole minutes, including edits and conversions. Start and end times retain minute precision. Weekly hours may be split unequally across days within the remaining LEC or LAB allowance, class hours, lunch exclusion and conflict rules. |
| DEC-10 | Import | **Confirmed** | PE and PATHFit subjects are distinct subjects with independent codes, titles, units and scheduling records. Import remains limited to the `Subjectcodes` sheet. Existing 98 workbook records are preserved; no missing PATHFit records are invented. |
| DEC-11 | Published edits | **Confirmed** | Edit in place. A save that causes a conflict is refused. An incomplete edit returns a curriculum to Draft and removes it from the public view. Complete edits show on the homepage at once. |
| DEC-12 | Stack | **Confirmed** | Django, Django REST Framework, MySQL and React. React with TypeScript is optional. P1-01 will check and pin versions. |
| DEC-13 | PDF engine | **Confirmed** | P5-03 uses the browser HTML/CSS print/save-PDF path. It is served from the application and printed through the browser on the real operating system; no additional PDF package is required for P5. |
| DEC-14 | Deadline | **Confirmed / Deferred** | Completion before the second semester remains the target. The owner deferred the exact date until further notice. |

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

## Stage A shared-session integrity

The owner approved the supplementary plan, accepted CR-01 and CR-02 and authorized migration 0006 on spa_dev followed by CR-07. With Stage E acceptance the closure count is 7/9. The original count remains 32/34.

DEC-04 now requires the same authorized session ID, two distinct curriculum subjects in one semester, correct participant and curriculum links, and matching instructor, room, component, day and interval. An independent request cannot select its own exemption. Unknown or inconsistent historical links confer no exemption.

The director API supports GET and POST at `/api/management/shared-sessions/` and GET, PATCH and DELETE at `/api/management/shared-sessions/<id>/`. A PATCH retains omitted fields. Supplying participants replaces membership. Edits validate all proposed subjects against other bookings before saving. Each subject keeps its own component balance. A change that leaves a published curriculum incomplete returns it to Draft. Group operations are atomic. Individual meeting PATCH and DELETE return 409 for linked meetings or matching unlinked legacy sessions pending review. The director must use the group endpoint for linked records.

### Migration impact

Core 0006 follows 0005. MySQL adds a nullable protected shared_session_id reference on core_meeting and unique (shared_session_id, curriculum_subject_id) pairs on core_meeting and core_sharedteachingsessionparticipant. Independent meetings may repeat a subject because their session ID is NULL. No data backfill, inferred link, deletion or change to historical snapshots occurs. A duplicate participant check runs before DDL and stops on duplicates. Existing group rows without verified links require separate reconciliation before group mutation.

The configured SPA migration account first applied 0006 to spa_test. Tests used the restricted account and existing schema without database creation or grant changes.

On 19 December 2026 the owner authorized 0006 on spa_dev. The configured migration account applied only this migration after the fresh backup, target and relationship checks. [Verification evidence](../testing/Test_Matrix.md#development-migration-0006) records data preservation and schema checks. No Stage A tests were repeated.

## Stage B administrative protections

CR-07 makes ClassType, Semester, Curriculum, CurriculumSubject, Meeting, SharedTeachingSession, SharedTeachingSessionParticipant and legacy Signatory view-only in Django Admin for users with existing view access. This includes superusers. Admin add, change, delete and bulk actions are disabled. Use the validated director workflow for scheduling and publication. This prevents direct changes to resource bookings, hour allowances, operating ranges, shared groups, publication state and historical role copies.

At Stage B, Maker, Checker and Approver were outside Admin. Stage F provides read-only access. Latest flags remain managed by curriculum creation. The restriction applies to Django Admin. Direct SQL and ORM scripts are outside this control. The owner accepted and closed CR-07.

## Stage C meeting editing

The owner authorized CR-05 only. Opening a meeting is a local selection. Save Changes uses the existing PATCH endpoint. Cancel discards the draft. Delete Meeting confirms the original saved interval even when the form has unsaved edits. Removing a curriculum subject also requires confirmation because it can remove its meetings. Linked shared meetings open read-only. Stage A still guards individual writes and Stage B still guards administrative writes.

The editor uses exact minutes and calculates both projected balances from saved rows excluding the edited ID. The server remains authoritative for scheduling and publication. No migration, PDF design or release change was required. [Three browser checks](../testing/Test_Matrix.md#stage-c-meeting-editor) passed. The owner accepted and closed CR-05.

## Stage D availability and conflicts

The owner authorized CR-03 and CR-04. The previous CSRF-enforced Director login from http://localhost:5173 returned HTTP 200 and authenticated successfully. No standalone login retest was needed.

The director-only GET endpoint `/api/management/curriculum-subjects/<id>/availability/` derives the semester and operating hours from the selected curriculum. It includes section bookings and optional instructor and room matches across Draft and Published schedules. The editing ID must belong to the selected subject. Only that row and verified peers of the same authorized shared session are excluded. Responses are private and marked no-store.

The editor uses minute intervals, permits touching endpoints and keeps cross-shift bookings in conflict calculations. Save waits for availability and stays disabled during a known conflict. View opens the relevant weekly schedule without losing the form. Django rechecks writes in the existing transaction. The owner accepted [Stage D](../testing/Test_Matrix.md#stage-d-availability-and-conflicts).

## Stage E shared teaching

CR-06 extends DEC-04 and supersedes the single-room assumption for rotating instructors. Keep the same authorized session, instructor, semester, component, day and exact interval across distinct sections. No arbitrary section count limit or separate rotation timetable applies. Each participant receives all minutes and reserves its assigned room throughout. Count the interval once for the teacher. Retain existing subject eligibility and independent component limits.

Require a specific Director preview and confirmation for creation, conversion of an existing independent meeting, membership and schedule changes, and deletion. Revalidate under locks. Cancel leaves all records intact. Removing down to one section will return its meeting to independent status after review. Preserve the authorizing account, timestamp and prior assignment history without fabricating legacy approvals. Keep the approved print layouts and restrict public output to published sections.

Stage E initially applied 0007 exclusively to spa_test. After accepting CR-06 the owner separately authorized 0007 on spa_dev and Stage F. The configured migration account applied only 0007 after the [backup and preflight](../testing/Test_Matrix.md#development-migration-0007). No historical authorization data was invented.

The management API now requires a POST to `/api/management/shared-sessions/preview/` with a complete proposal or the session ID and delete intent. This returns a signed review without saving anything. A subsequent POST, PATCH or DELETE accepts only the confirmation, bound to its Director, action, session and reviewed assignments. The ten-minute expiry is a technical safeguard. The server locks and recalculates the proposal and rejects changed or invalid data before committing. A new preview is necessary after a rejection.

The reviewed removal of one participant deletes that participant's linked meeting. If only one remains, its meeting ID survives with a NULL shared link. Deletion removes all linked meetings. The Director's authorization event and before/after data remain even when the group is gone. A separate history table allows that retention without keeping deleted sessions on the timetable. No authorization is inferred for historical personnel.

Stage E is closed. See [CR-T15](../testing/Test_Matrix.md#stage-e-shared-teaching). Large-group PDF pagination remains a final release review item.

## Stage F administrative usability

All 17 SPA models have dedicated list views or shared configurations. Scheduling, legacy signatory, three role histories and authorization events remain view-only even for superusers. The authorization detail renders only selected assignment fields. School settings use the existing institution and campus heading convention. The admin form exposes the heading and branding uploads, excluding raw configuration JSON. No database grants changed.

The owner accepted CR-08 after [CR-T14](../testing/Test_Matrix.md#stage-f-admin-usability) and separately authorized metadata-only 0008_admin_plural_labels on spa_dev. The two plural labels emitted no executable SQL. Migration status and unchanged application tables were verified. This authorization excluded spa_test.

## Final release correction, 19 December 2026

The owner revised DEC-09 after acceptance. Every individual, Combined Class and Rotating Instructor meeting must last at least 30 whole minutes, including edits and conversions. Start and end times retain minute precision. No extra maximum or new scheduling increment applies. Existing lunch, operating hours, conflicts, component balances and group authorization remain binding. The read-only development audit found no short historical rows. No migration or data correction is required.

Program by Section must fit one Legal portrait page. Keep the full instructor name, subject code, LEC/LAB label and assigned classroom. Adjust wrapping and spacing within the original block, with a 6.5 pt minimum. If the information still cannot fit, refuse the schedule and identify the day, time, meeting and reason. Show all issues on screen. Browser printing of a refusal produces a single diagnostic with the first issue and a count when applicable. Never issue a partial timetable, overflow list or continuation sheet. Teacher Schedule retains multi-page printing.

Roadmaps remain at 34/34 and 9/9. This authorizes a local candidate only.

## Stage G signatory and reference decision

The owner moved verification of actual personnel and positions to [pre-deployment operations](../Pre_Deployment.md). Creation still requires valid editable names and positions for all three roles. Neither automatic defaults nor prior appointments confer authority. Preserve per-role normalized uniqueness, atomic latest selection, protected links, copied values and historical blanks. The [reference review](../P0_Review.md) was accepted by the owner. Stage G, P0-02 and P0-03 are closed. Original development is 34/34 and corrective work is 9/9 (both 100%). Authorization covers local release preparation only.

## Final P0 reconciliation, 19 December 2026

| Task | Decision and evidence | Status |
| --- | --- | --- |
| P0-01 | DEC-05, DEC-06 and DEC-09 govern scheduling. Five consecutive teaching hours are permitted and do not set a ceiling. The owner deferred the exact deadline and official expansion of SPA until further notice. Use SPA without expansion. | Complete under the roadmap provision for non-blocking answers. |
| P0-02 | [Version 1](../P0_Review.md) reconciles the original analysis with the delivered system. Original UC and TC identifiers remain intact. | Owner accepted. |
| P0-03 | All listed reference materials are accounted for. The owner approved both layouts. Current personnel cannot be established from print samples or editable defaults. | Owner accepted. Verify personnel privately before deployment. |

These decisions supersede the open duration question in the earlier lunch review.

### Protected references for P0-03

| Evidence under docs/references | Decision supported |
| --- | --- |
| BIT-CompTech-1A.pdf and pdf-design/ | Approved section reference and corrected HTML, CSS, JavaScript and print assets. |
| Program_by_Section_Sample.pdf and images/CtuGinatilan.jpg | Retained sample and additional campus image. Neither supersedes the approved design. |
| images/ctu_logo.png, images/Bagong_Pilipinas.png and images/report_footer.png | The three production print images are available. |
| Subject_Codes.xlsx | Subjectcodes is the approved sheet. The P7 import confirmed 98 records. |
| SPA System Analysis and Design (2).pdf | Original 17 December draft preserved. Its title does not establish an expansion of SPA. |

The approved role defaults are OIC-Campus Director for Prepared by and Approved, and Dean of Instruction for Certified True & Correct. A default title or a historical signature cannot identify a current authorized signer. Record confirmation through the protected source or responsible custodian. Keep personal details out of public documentation.

All three P0 tasks are closed. Both PDF designs remain approved.

## P1 Preparation Readiness (historical checkpoint)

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
- P5-04: Passed synthetic visual verification for one Day and one Night one-page sample. See P7 closure below for subsequent local approval.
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

See [evidence](../release/Acceptance.md). Local automation does not constitute a director signature, institutional print approval or LAN validation. The owner subsequently closed P7 on the local evidence. HSTS remains deferred. Historical LEC overages remain unchanged.

## Release review correction and design approval

The owner approved the Program by Section and Teacher Schedule designs. This approval covers the layouts only. New schedules require a valid name and position for Maker, Checker and Approver after applying editable defaults. Historical blanks remain unchanged. Sanitized requirements, relationship, UI/UX and print documentation are included in the candidate.

## P7 owner closure, 19 December 2026

The owner accepted the P7-01 local rehearsal, both PDF designs and the P7-02 release package. P7 is closed at 31/34 completed tasks (91.18%). The only remaining work is deferred P0 reconciliation.

The original approved archive is preserved at release/approved-P7/SPA-P7-review.zip. Its recorded SHA-256 is `acbb3dcffb5f3ed98f46c9cfaa3eb68a3c256a0ac3690d83f8a48557e92c9637`. The archive and its checksum remain unchanged. Approval does not imply a school LAN rehearsal, physical print sign-off or permission to deploy.

## P0 scheduling policy confirmation

The owner confirmed DEC-05 for all seven days. Day runs from 07:00 to 19:00 and Night from 16:00 to 21:00 every day, Monday through Sunday. No class may overlap lunch from 12:00 to 13:00. Five consecutive teaching hours are allowed. There is no midyear semester. Room capacity remains flexible.

The five-hour allowance does not establish a maximum for a single meeting or a cap on consecutive teaching hours. No numerical room limit was supplied. Other approved scheduling rules remain unchanged.

The original approved P7 archive predates this clarification. The owner subsequently authorized backend lunch validation and regeneration of the local package.

## Lunch validation follow-up

Meeting creation, partial edits and shared sessions now reject any interval starting before 13:00 and ending after 12:00. Exact contact with either endpoint is allowed. Admin forms and ordinary model saves use the same rule. No migration, backfill or automatic correction was applied.

A read-only audit of spa_dev found no lunch violations in two schedules with four meetings and zero shared sessions. This audit concerns lunch only. The earlier LEC overages remain unchanged. At that checkpoint duration, date and terminology were unresolved. The final P0 decisions above supersede that status.

## Public interface reconciliation, 20 December 2026

The revised homepage specification supersedes the original public folders and top-left login placement. TC-42 now checks **Log in** at the right of the header as the first keyboard stop. The Curriculum and Teachers switch, Shift heading and View button reflect the public labels under DEC-03. DEC-07 still limits public schedules to Published records.

The owner requested UI/UX improvements and documentation updates. The [interaction notes](../design/UI_UX.md) and [local checks](../testing/Test_Matrix.md) cover the new empty state, schedule details and sign-in feedback. Visual acceptance is pending. The original 34 tasks and nine corrective items remain closed. Final release acceptance, package regeneration and institutional deployment remain on hold.

## CTU campus configuration extension (28 December 2026)

Owner-approved scope: one independent SPA installation and database per CTU campus.
No campus sharing, new account hierarchy, deployment, or schedule versions.
The school information form contains only optional campus name and address.
Cebu Technological University and CTU remain fixed, because every independent
installation belongs to CTU. Existing legacy branding columns are retained for
compatibility and the approved print assets, layouts and signatory snapshots
remain fixed.

Unit conversions are configurable; the default LEC rate is 60 minutes per unit
and the default LAB rate is 180. Rates are stored in whole minutes, respecting
the existing 30-minute meeting minimum. New curriculum assignments copy the
rate-derived requirements; existing assignments do not recalculate. The existing
academic-year and semester relationships are preserved; terms may have a
configurable name and positive numeric sequence. Day and Night remain the only
new class type names. Named break intervals are configurable per class type;
default Day lunch is 12:00–13:00. Changes that would invalidate existing
meetings are rejected. Departments and programs are campus-local catalogs.
A curriculum may reference a program; existing sections are not assigned a
program by inference. The existing subject code and descriptive title remain
the course catalog, not a second duplicate catalog.

Migration 0009 preserves previous rows and copied hours. Owner review and
production MySQL migration are separate from isolated development tests.

## Standalone programs (core 0013)

The director manages programs directly in School Settings. Only a unique
program code and a title are required. This supersedes the department
requirement introduced in 0009. Migration 0013 drops the program's department
reference and the department table. It preserves program records and links
from curricula, including drafts in the recycle bin. Verify a backup before
upgrading because the deleted department data cannot be reconstructed.

## Official section print, 30 December 2026

The BIT-CompTech Legal portrait reference governs new section printouts. The
director may enter Major and Assignment independently of Program. Both labels
remain visible when blank. Each timetable block shows the saved subject code,
instructor and room. This supersedes the earlier requirement for additional
LEC/LAB labels in section PDFs. Scheduling still tracks both components.
Previously authorized signed copies keep their original details and artwork.
