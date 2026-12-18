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
| DEC-08 | Official output | **Confirmed / Open** | The official PDF must include LEC and LAB labels. The latest official template, logos, header, signatories and layout remain required for P0-03/P5. Paper size remains open. |
| DEC-09 | School policies | **Proposed / provisional** | Lunch break is 12:00 to 13:00. Five consecutive teaching hours are allowed. No maximum individual class duration has been confirmed. No midyear term is proposed. Room capacity must remain within safe occupancy limits. Final written confirmation is pending. |
| DEC-10 | Import | **Confirmed / Open** | PATHFit 1 and PE 1 refer to the same subject. Import remains limited to the `Subjectcodes` sheet. The canonical subject code is open and must be confirmed before import mapping is completed. |
| DEC-11 | Published edits | **Confirmed** | Edit in place. A save that causes a conflict is refused. An incomplete edit returns a curriculum to Draft and removes it from the public view. Complete edits show on the homepage at once. |
| DEC-12 | Stack | **Confirmed** | Django, Django REST Framework, MySQL and React. React with TypeScript is optional. P1-01 will check and pin versions. |
| DEC-13 | PDF engine | **Open** | Selection is deferred to P5-03, with an HTML/CSS option and a pure-Python option to be tested on the real server operating system. |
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
2. What is the canonical subject code for the equivalent of PATHFit 1 and PE 1?
3. What paper size must the official PDF use?
4. What is the exact project completion date before the start of the second semester?
5. What does SPA stand for, if anything?
6. May the provisional DEC-09 answers become final: 12:00 to 13:00 lunch break, five consecutive teaching hours allowed, no midyear term, and flexible room capacity within safe occupancy limits? No maximum individual class duration has been confirmed.

## P0 Blocking and Non-Blocking Requirements

Blocking P0-03/P0 gate requirements:
- Latest approved official Program by Section PDF.
- Signatory names and positions.
- Canonical subject code for the equivalent of PATHFit 1 and PE 1.
- Weekend-specific approved hours.
- Final DEC-09 written confirmation.
- Official PDF paper size.
- Exact project completion date.

Non-blocking requirements:
- PDF engine selection is deferred to P5-03.
- Weekend-specific hours are deferred to P4 scheduling implementation.
- Canonical PATHFit 1/PE 1 subject code is deferred until import implementation in P2.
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

Verified P1 implementation:
- P1-01: Python, Node.js, npm, VS Code, MySQL 8.4 and the MySQL user PATH entry were verified. An isolated local MySQL instance runs on port 3307; `spa_dev` and `spa_test` are configured.
- P1-02: Django 6.1.2, Django REST Framework 3.18.3, django-cors-headers 4.9.0 and mysqlclient 2.3.0 are pinned. The reconciled core migrations and synthetic P1 seed command were applied.
- P1-03: Session login/logout, protected management status, published-only public curriculum routes and public teacher routes were implemented and runtime-probed.
- P1-04: The React Vite shell includes public curriculum/teacher folders, the Log in entry point and the director sidebar placeholders.

Verification:
- Django system check: passed.
- Django migration check: no missing migrations.
- Django P1 tests: 4 passed on MySQL.
- Frontend test: 1 passed.
- Frontend lint: passed.
- Frontend build: passed.
- Runtime API: public routes 200, unauthenticated management route 403, director login succeeds and management status returns authenticated.
