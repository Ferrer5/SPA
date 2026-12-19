# Test Matrix - Reconciled P0-02 Draft

Preserve TC-01 to TC-57 and extra test IDs unchanged.

## Original TC-01 to TC-57 verification

The original IDs and meanings are preserved. Owner decisions affect only scheduling, public viewing, combined sessions, component instructor assignment and publication expectations.

| TC range | Original expectation preserved |
|---|---|
| TC-01 to TC-06 | Public homepage access, correct/incorrect/empty login, logout/Back, protected director actions and unauthenticated refusal. |
| TC-07 to TC-08 | School year 2027-2028 creation; duplicate 2026-2027 and nonconsecutive 2026-2029 rejection. |
| TC-09 to TC-11 | Subjectcodes import of 98 records, subject-unit import/calculation and duplicate code rejection; PE and PATHFit are distinct codes when present. |
| TC-12 to TC-16 | Curriculum student count, duplicate-name, subject selection, empty schedule and used-subject snapshot behavior. |
| TC-17 to TC-27 | Component plotting, teacher shading, conflicts, touching boundaries, second-term isolation, Night grid and day/time selection order. |
| TC-28 to TC-35 | Publishing, public visibility, direct Draft-link protection, live published edits, print, phone layout and teacher deactivation. |
| TC-36 to TC-43 | Conflict View popup, automatic end times, shortened length, first-open curriculum form, subject label, director dashboard, public homepage and PDF print layout. |
| TC-44 to TC-54 | Teacher shading, tooltip, teacher switching, semester isolation, Draft isolation, Night/Day conflict handling, meeting reopen/edit and server bypass refusal. |
| TC-55 to TC-57 | Sample preparations removal/addition and read-only preparation count. |

## Reconciled affected expectations

| ID | Reconciled expectation |
|---|---|
| TC-17 to TC-27 | Schedule and conflict behavior includes Day 07:00 to 19:00 and Night 16:00 to 21:00, as applicable. The same hours apply Monday through Sunday. |
| TC-36 to TC-38 | Independent teacher, curriculum and room overlaps are rejected. Touching times remain allowed. |
| TC-44 to TC-54 | LEC and LAB may use different instructors. Authorized shared teaching sessions and independent meeting conflicts must be distinguished. |
| TC-28 to TC-33 | Public and publication behavior includes account-free LAN viewing of Published curriculum and teacher schedules. Draft and management endpoints remain denied. |
| TC-31 | A complete edit remains Published; an edit that leaves required hours incomplete returns the curriculum to Draft and removes public access. |
| TC-34 | Deactivate a used teacher; old schedules remain and the teacher is not offered for new schedules. |
| TC-41 | Render the director dashboard with a light shell, rounded New button, School Year/Teachers/All Subjects in source order and folder rows with icons. |
| TC-42 | Render the public homepage on the LAN with the Log in action at the top left and no New/edit/delete controls. |
| TC-43 | Print BIT-CT-1A with institutional logos in the header, three signatories in a right column and the summary/total units below the grid. |
| TC-55 to TC-57 | Sample preparations, units and hours remain reconciled at 8 subjects, 25 units and 35 hours. |

## Existing extra tests

| Test | Reconciled acceptance criterion |
|---|---|
| SCH-01 | LEC and LAB of one subject may have different instructors. |
| SCH-02 | Use the same Day and Night ranges on all seven days. Check overlapping Day and Night classes by actual time. |
| SCH-03 | Concurrent saves of conflicting meetings allow only one successful independent booking. |
| SCH-04 | Independent overlaps in the same room or with the same teacher are rejected unless explicitly represented by an authorized shared teaching session. |
| SCH-05 | An edit that leaves a Published curriculum incomplete returns it to Draft and removes it from the public view. |
| IMP-01 | Bad import preview changes nothing. A confirmed import is all-or-nothing and lists row errors. |
| IMP-02 | Importing again does not create duplicates or silently overwrite. |
| PDF-01 | Legal portrait, 612 x 1008 pt. Fonts, positions, logos, borders, signatories, LEC/LAB labels, summary and page fit are subject to owner review against the corrected template. |
| PDF-02 | The PDF shows exact meetings and details, with no drafts, and handles long names and many subjects. |
| OPS-01 | A backup restores into a throwaway database and reproduces the same schedule. |
| OPS-02 | School-network devices view only Published schedules. Edit and draft endpoints remain denied, and nothing is exposed to the internet. |

**P0 acceptance clarification.** No class or shared session may overlap 12:00 to 13:00. A meeting ending at noon or starting at 13:00 does not overlap lunch. Five consecutive teaching hours are permitted. These criteria do not establish a maximum meeting duration. See the focused lunch checks below.

## P1 Gate Verification

| P1 gate | Result |
|---|---|
| Django system check | Passed: 0 issues |
| Migration consistency | Passed: no missing migrations |
| Django P1 tests | Passed: 9 tests |
| Frontend test | Passed: 2 tests |
| Frontend lint | Passed |
| Frontend build | Passed |
| Public API runtime | Passed: curriculum and teacher routes 200 |
| Management API runtime | Passed: unauthenticated 403; authenticated director status 200 |
| School-year validation | Passed: YYYY-YYYY format, consecutive and duplicate rules |
| CSRF login | Passed: login requires a CSRF token |
| Login rate limiting | Passed: sixth failed attempt is blocked |
| Director authorization | Passed: non-director management user denied |
| Docker restart cycles | Passed: verified graceful shutdown/start cycles at 10:34, 10:39, 10:41 and 10:43; at least three post-init cycles preserved school-year count 1 |
| Database integrity | Passed: checked `spa_dev` tables returned OK |
| Test database isolation | Passed: `spa_test` contained 0 tables |
| P1 Django regression | Passed: 9 tests |
| P1 frontend regression | Passed: 2 tests |
| P2 Django regression | Passed: 7 P2 tests; 16 P1+P2 tests total |
| P2 teacher CRUD | Passed: add, edit and deactivate |
| P2 room CRUD | Passed: duplicate and deactivate |
| P2 subject CRUD | Passed: duplicate, deactivation and 1/3 hour formulas |
| P2 import preview | Passed: 98 source rows; PE and PATHFit codes remain independent |
| P2 import repeat | Passed: existing workbook codes produce duplicate preview errors |
| P2-03 DEC-10 targeted | Passed: 4 import/duplicate/distinct-record tests |
| P2-03 flexible importer | Passed: 8 CSV/XLSX/worksheet/mapping/template/atomic tests |
| P2 class/settings/signatory | Passed: create class type, header and blank signatory placeholder |
| P3 negative/duplicate curriculum | Passed: negative student count and duplicate name rejected |
| P3 8-subject totals | Passed: 25 units, 35 hours, 8 preparations |
| P3 subject snapshots | Passed: master title/unit edits do not change copied curriculum values |
| P3 preparation updates | Passed: removing one subject reduces preparations |
| SCH-03 concurrency | Passed: two concurrent conflicting bookings produced one success and one conflict |
| P5 incomplete publication | Passed: incomplete curricula are refused publication |
| P5 published edit | Passed: removing the final required meeting returns a Published curriculum to Draft |
| P5 public visibility | Passed: public lists/details and teacher schedules exclude drafts |
| P5 print view | Passed: published curriculum print HTML renders institution header, details, subjects, meetings, summary and signatory placeholders |
| PDF-01 Day acceptance | Passed: Legal portrait HTML, CTU/Bagong assets, LEC/LAB labels, 07:00-19:00 range, merged meeting cells and signatory names |
| PDF-01 Night acceptance | Passed: Legal portrait HTML, CTU/Bagong assets, LEC/LAB labels, 16:00-21:00 range, merged meeting cells and signatory names |
| PDF-02 synthetic samples | Passed: one synthetic Day and one synthetic Night PDF rendered on one Legal portrait page and visually checked |
| P3 runtime smoke | Passed: curriculum subject selection yields 3 units, 5 hours and 1 preparation |
| P4 remaining-hours/end-time | Passed: end time calculated and excess component hours rejected |
| P4 overlap safeguards | Passed: teacher/room/curriculum overlaps rejected |
| P4 exact boundaries | Passed: touching times allowed |
| P4 operating ranges | Passed: meetings outside Day/Night ranges rejected |
| P4 shared sessions | Passed: authorized shared meetings create linked participant meetings |
| P3 negative/duplicate curriculum | Passed: negative student count and duplicate name rejected |
| P3 8-subject totals | Passed: 25 units, 35 hours, 8 preparations |
| P3 subject snapshots | Passed: master title/unit edits do not change copied curriculum values |
| P3 preparation updates | Passed: removing one subject reduces preparations |

## P5-S targeted verification, 19 December 2026

Nine Django tests passed against retained spa_test on MySQL 8.4. No broad regression run.

| Check | Result |
| --- | --- |
| Defaults, reuse and snapshots | Passed. Protected defaults, manual input, user precedence, latest fallback, changed positions, normalized reselection, immutable snapshots and prior print values. |
| Database constraints | Passed for all three roles. Duplicate pairs, second latest, uppercase LATEST and invalid status rejected. |
| Late failure | Passed. Forced curriculum save failure restored previous latest and rolled back new people. |
| Curriculum validation | Passed. Negative count and duplicate curriculum rejected. |
| Remaining hours and end time | Passed. Calculated end and excess LEC rejection. |
| Component minute boundaries | Passed. Separate LEC and LAB creates and edits reject one minute over and accept exact edits. |
| Historical public print | Passed. Neither legacy nor latest values fill missing snapshots. |
| Day management print | Passed. Director access, Legal layout, Day data and all three saved names and positions. |
| Night management print | Passed. Night range, timetable and all three saved names and positions. |

Frontend production build passed. Browser review of [Day](pdf-samples/day-p5s.pdf) and [Night](pdf-samples/night-p5s.pdf) confirmed one 612 x 1008 pt page each, loaded logos and footer, merged LEC/LAB blocks with rooms, summary and all three vertical roles. No overflow warnings or visible clipping. Synthetic names only. After the final layout changes, all three print tests passed on spa_test. The Day and Night tests created schedules through the API, verified each role reference and both copied fields, published the schedules and checked all six print values. At 100% Chrome zoom the Bagong Pilipinas mark measured 107 x 91 pixels versus 107 x 92 in BIT-CompTech-1A.pdf. The 1.5 pt grid rendered at two pixels, matching the typical reference stroke. The owner approved both revised samples and closed P5-S08 and P5 on 19 December 2026 using the existing results.

Read-only historical audit found Day curriculum/subject 5/5 (meetings 6, 7) and Night 6/6 (meetings 8, 9). Each has 240 LEC minutes against 180 allowed. No LAB overruns found. Original insertion method unverified. No edits made.

## P6 verification, 19 December 2026

| Check | Evidence |
| --- | --- |
| Django regression | 45/45 in 306.466 seconds, one full run on retained spa_test. Python 3.13.7, Django 6.1.2, MySQL 8.4.13. Includes SCH-03 concurrent conflict, CSRF, authorization, read-only public API, import error handling and invalid meeting durations. |
| React | 2/2 Vitest tests, lint and Vite production build passed once. |
| Browser workflow | Passed. The first driver run stopped before login because Enter lacked the carriage return. Only this affected test was repeated. Tab focus and Enter opened login. Created a second curriculum, selected a subject, assigned a teacher and room, saved a meeting, published, logged out, opened the published schedule and loaded the benchmark print view. Two published schedules and 14 meetings verified at the end. |
| Accessibility sample | Public page at 390 x 844 had 390 px scroll and viewport widths. Login control had visible keyboard focus and 6.42 to 1 contrast. Public heading contrast was 14.68 to 1. These are spot checks, not a complete accessibility audit. |
| OPS-01 | Passed. The UTF-8 backup spa_dev-20261219-110024-557850.sql and SHA-256 sidecar are in the ignored backups/logical folder. The isolated restore matched the source dump byte for byte across all 26 tables. Both published curricula, four meetings, three legacy signatories and blank assignments were retained. No triggers, routines, views or events were present. Three offline refusal checks confirmed that an occupied target, changed source or failed checksum prevents restoration. |
| Signed recovery | Passed separately. Two synthetic schedules with distinct role histories and accented names were exported from spa_test in memory. Temporary tables inside spa_restore_test verified all three linked IDs, role statuses, names, positions and six copied fields per schedule. Temporary tables disappeared on disconnect. The browser and fixture tests left zero curricula in spa_test. |
| Security | Public and director routes, settings, dependency pins, private-file exclusions and import messages reviewed. No tracked .env or logical backup. npm audit reported zero advisories. pip check passed. With debug disabled and HTTPS enabled in a process-only simulation, Django check --deploy reported only security.W004 for HSTS. |
| OPS-02 | No school LAN test or deployment. Written administrator authorization required. |

### Development benchmarks

One successful local browser pass on Windows with Chrome 158.0.8127.109 headless, 1366 x 768, fresh profile, built React client, same-origin Django live test server on loopback, debug disabled and Docker MySQL on the same workstation. The initial Day fixture had 40 students, one teacher and room, eight selected subjects, 25 units, 35 hours per week and 13 meetings. The second schedule was created through the UI with one subject and a one-hour meeting. No application load generator or network throttling. Wall-clock action to observed UI readiness with 20 ms polling. Single samples do not predict LAN or concurrent-user performance.

| Operation | Benchmark | Observed | Outcome |
| --- | ---: | ---: | --- |
| Public home through schedule and teacher cards | 2 s | 362 ms | Passed |
| Dashboard after authentication response | 2 s | 360 ms | Passed |
| Eight-subject curriculum open | 2 s | 212 ms | Passed |
| Meeting create through refreshed remaining hours | 1 s | 268 ms | Passed |
| Published print view through 13 blocks, images loaded and no layout warnings | 5 s | 345 ms | Passed |

The entire login submission through dashboard took 3,977 ms. This exceeds two seconds if login is included. Password hashing was unchanged. Meeting creation is the measured write path. PDF preparation ends at browser print readiness and excludes the print dialog, saving and physical printing.

The browser test lives in backend/core/p6_browser.py and scripts/p6_browser.py. It uses the workstation Chrome executable and system Python with websocket-client, plus a frontend build under backend/.venv/p6-build. The recovery test is explicit because it requires Docker and the approved restore schema. Use the core.p6_browser.BrowserGate.test_browser or test_signed_recovery label only on disposable spa_test with the local test runner and --keepdb. Transaction tests clear test data. Never point the test runner at spa_dev or spa_restore_test.

### P6 dependency patch verification, 19 December 2026

The local environment changed only Django 6.1.2 to 6.1.4 and python-dotenv 1.2.1 to 1.2.4. All six requirements matched installed versions. pip check, Django system checks, environment loading and backup configuration parsing passed.

Six focused tests passed on retained spa_test in 42.331 seconds. Coverage included login/logout and session status, login CSRF, non-director denial, import error confidentiality, workbook preview and confirmation, and published detail with draft exclusion. No full regression or restore rerun.

PyPI release metadata returned no active advisories across 11 installed packages. npm audit reported zero vulnerabilities. With debug disabled and HTTPS enabled in the check process only, Django check --deploy reported security.W004 for unset HSTS. This remains an administrator decision before deployment. No school network checks or configuration changes were made.

### P6 acceptance, 19 December 2026

The owner accepted P6-01 through P6-03 on the results above, including OPS-01 and the dependency follow-up. No tests were repeated for closure. HSTS (security.W004) remains deferred until administrator confirmation of HTTPS readiness. OPS-02 has not been performed on the school network.

## P7 local verification, 19 December 2026

See [P7 acceptance evidence](../release/Acceptance.md) for the single browser run and the owner decision. No prior regression suite was repeated.

| Verification | Result |
| --- | --- |
| Published terms and filtered curriculum and teacher lists | Passed. Draft-only terms and teachers absent. Invalid filters rejected. |
| Curriculum detail and print | Passed. Draft and wrong-term direct requests denied. |
| Teacher detail and print | Passed. Only the chosen term was included. Names and rooms escaped, exact times preserved and print denied after return to Draft. |
| Director creation and print | Passed. Selected URL term took precedence over a conflicting payload. Wrong-term print denied. |
| Partial component time | Passed. A 45-minute LEC and 76-minute LAB left 15 and 104 minutes respectively. Three display formatting checks passed. No change to meeting validation. |
| P7-01 | Browser workflow passed once. After correcting the teacher footer, only the affected print test was repeated and the teacher PDF was re-rendered from saved data. Both [section](pdf-samples/section-p7.pdf) and [teacher](pdf-samples/teacher-p7.pdf) samples are one Legal page. |
| P7-02 | ZIP integrity, manifest hashes, five migration files, private-file exclusions, secret scan, original section assets, extracted Django check, teacher template and three print images passed. Extracted checks used the existing spa_test connection via process-only settings. No school installation. |

The clean package initially lacked connection settings for the Django MySQL version check. Supplying restricted credentials at runtime resolved it. The document archive contains no configured database credentials.

## Release review follow-up

The owner approved both PDF designs. One targeted test, P3CurriculumTests.test_required_creation_signatories_preserve_blank_history, passed on spa_test. Missing or invalid values were rejected before saving, a valid schedule received all three links, deliberately cleared defaults were rejected, and the historical fixture retained all blank snapshots. No full regression suite was repeated.

## P7 closure, 19 December 2026

The owner accepted P7-01 (local rehearsal and both PDF designs) and P7-02 (release package) using the existing evidence. No tests were repeated for closure. OPS-02 and physical printing were outside the local rehearsal.

## DEC-09 lunch validation

Five targeted tests passed in 12.161 seconds on the existing isolated spa_test database. No full suite was run.

| Check | Result |
| --- | --- |
| test_lunch_create | Passed. Saturday LAB meetings within, crossing or spanning lunch were rejected. End at 12:00 and start at 13:00 succeeded. |
| test_lunch_edit | Passed. Sunday changes to start or duration could not introduce an overlap. Rejected edits left the stored interval intact. Both boundary edits succeeded. |
| test_lunch_shared_session | Passed. Invalid intervals left no session, participant or meeting rows. Both valid boundary sessions saved for both participants. |
| test_lunch_model_validation | Passed. Model validation and ordinary saves rejected an overlap of one second past noon for both models. |
| test_component_minute_limits_create_edit | Passed. Separate LEC and LAB minute limits still apply. The excess-duration example now starts at 13:00 so the lunch rule does not mask the intended check. |

A read-only spa_dev transaction checked all four meetings across two curricula and all zero shared sessions using start < 13:00 and end > 12:00. No lunch overlaps were found. No existing data was changed.
