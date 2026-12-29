# SPA Test Matrix, version 1

## Pointer and keyboard focus, 21 December 2026

Chrome reproduced a focused, outlined **School Years** heading after session restoration. The corrected build left it unfocused with no outline on reload. Clicking the heading kept the outline hidden and set the static text caret to transparent. The school year field retained its caret and supported typing and selection. Pointer navigation left the destination heading unfocused. Keyboard activation focused the destination heading, then Tab visibly highlighted each of the three dashboard shortcuts and the school year field in order.

## Director session on refresh, 21 December 2026

Chrome reproduced the original issue with a synthetic Director on the isolated Django test server. After refresh the session endpoint returned 200 while the UI showed **Log in**. With the correction, refreshing from Curriculums restored **School Years** on desktop and mobile without another login request. Explicit logout and a missing session cookie both kept management records closed on refresh. Delayed data showed the workspace skeleton. Simulated HTTP 503 responses during session verification and room loading both recovered through **Retry session**. All 50 frontend tests, lint and the production frontend build passed.

## Opening transition, 21 December 2026

Chrome checks passed at 1280 and 320 CSS pixels on the local frontend build. A delayed semester request started during the opening and the skeleton remained after the animation ended. Clicking or focusing **Log in** with Tab dismissed the opening. Returning from login kept it dismissed. Reloading replayed it. At 390 CSS pixels with reduced motion, the opening was hidden and the skeleton stayed static. All 46 frontend tests, lint and the frontend build passed.

## Cross-workflow QA, 21 December 2026

All ten findings passed local retesting, including the three high-priority publication checks. The [functional QA report](QA_2026-12-21.md) records the corrections, original reproductions and local test adaptations. The rerun passed 76 Django tests, 14 supplemental checks, 16 frontend tests, nine browser and admin cases, two adapted P6 cases and a Director walkthrough. The earlier results below describe their original checkpoints. Release acceptance, packaging and deployment remain on hold.

## Director workspace, 21 December 2026

The local login, Director dashboard, Curriculums navigation and logout check used the configured loopback services. The populated Director walkthrough used fictional browser responses, including delayed requests. No curriculum, import, publication or scheduling writes were made to the school database.

| Check | Result |
| --- | --- |
| Frontend | Lint, production frontend build and 11 Vitest checks passed. The new cases cover active navigation, active counts and noninteractive loading placeholders. |
| Layout | Checked the seven sections, curriculum detail, individual meeting editor, shared sessions and combined review in Chrome at 1366, 1024, 901, 768, 640, 390 and 320 CSS pixels. No page overflow was detected. |
| Loading | Delayed initial data, semester list, curriculum detail, workbook analysis, preview, meetings, availability, shared editor and shared review. Verified shimmer with standard motion and static placeholders with reduced motion. |
| Navigation and records | Opened Teachers through the mobile menu, filtered a teacher and opened Edit. Switching semesters during a delayed section request kept the new semester visible. |
| Import | Mouse and keyboard opened the file picker. Checked sample CSV and XLSX filenames, including a long filename, at all seven widths. The picker was disabled during analysis. A second worksheet stayed selected. Mapping controls were disabled during preview. Remapping removed the previous confirmation action. |
| Scheduling | Pending availability, 29 minutes and a conflict each disabled individual Save. A valid sample interval enabled it. Opening and closing conflict details preserved the duration. Combined review opened and closed with Escape. The rotating editor showed both room assignments. |

These were focused UI checks. Server-side writes, full backend regression, physical printing, LAN access and release acceptance were outside this pass.

## Loading states, 20 December 2026

Frontend lint, production build and all eight Vitest checks passed. Three new checks cover initial loading, teacher and curriculum placeholders, and the pending weekly detail.

Chrome checks used deliberately delayed local browser responses at 1366, 768, 721, 720, 390 and 320 CSS pixels. Initial, curriculum, teacher and expanded-week placeholders fit without horizontal overflow. Closing a pending detail removed its placeholder. Switching terms removed the previous detail. The sign-in button stayed disabled while the simulated request was pending. With reduced motion enabled, the shimmer, table entrance and sign-in spinner animations were absent.

## Public schedules and login, 20 December 2026

These checks cover the local UI revision. The earlier handoff reported HP-01 through HP-11 passed with a simulated HP-12. The live login check below adds local evidence for HP-12. Owner visual review and release acceptance remain pending.

| Scope | Local result |
| --- | --- |
| Frontend | Lint, five Vitest checks and the production frontend build passed. Three new tests cover chronological copied subjects, grouped teacher time and empty meeting lists. |
| HP-01, HP-02 | The live local database returned no published terms. Chrome showed **Check again**. Simulated failures at the semester, list and detail levels recovered with **Try again**. |
| HP-03 to HP-07 | Simulated published rows verified Day, Night, custom and missing shifts, teacher rows without Shift, case-insensitive filtering, clearing search, focus return, active switch, delayed semester responses and one open row. Weekday and start-time order retained minute precision. |
| HP-08 | Both print link paths included the selected semester. The teacher link targeted a new tab. Publication enforcement and PDF generation were outside this UI check. |
| HP-09 to HP-11 | Chrome at 1366, 768, 721, 720, 390 and 320 CSS pixels showed no horizontal overflow in the checked public and login layouts. Long sample names and titles wrapped. Tab reached Log in first and Enter opened the form. No external requests were observed. |
| HP-12 | Live loopback sign-in with the configured Director account reached the dashboard. Curriculums opened and Log out returned to public viewing. A simulated login rejection displayed the correction hint. Password visibility and clearing on return were checked with sample input. |

Populated schedules and failed requests used fictional browser responses. No school schedules were added. The checks did not repeat the full backend suite, school LAN exercise or physical printing.

## Authorized final correction, 19 December 2026

Owner-approved development remains 34/34 and corrective work remains 9/9. This verification supersedes the earlier Day clipping result for the new candidate.

| Target | Verified result |
| --- | --- |
| Historical audit | Read-only spa_dev inspection on spa-mysql84 found 4 meetings, minimum 120 minutes, 0 shared sessions and 0 intervals under 30 minutes. No records changed. |
| Isolated scheduling checks | Eight spa_test cases passed. Individual creation and editing, conversion and both shared types enforce the 29/30 boundary. Confirmed 07:40–08:10, 31 minutes, atomic rejection, shared review, operating hours, conflict, lunch and independent LEC/LAB limits. |
| Production frontend | Focused Chrome case passed on spa_test for 29/30, 07:40 end calculation and both shared review controls. Targeted lint and production build passed. |
| Actual Chrome section PDFs | Verified text and dimensions of 24 synthetic cases, each 612 × 1008 pt, with rendered image inspection. 17 schedules and 7 explicit refusals. No extra pages. Both shifts fit normal 30-, 60- and 300-minute meetings. Six combined/rotating one-hour entries per shift retained the 55-character instructor and rooms. |
| Readability boundary | At 30 minutes the 55-character name failed only on Day. The 212-character name and the 50-character code paired with a 100-character room each triggered refusal at 30 minutes on both shifts and at 60 minutes on Day. Both extremes fit five hours. Each refusal identified the interval, full details and 6.5 pt limit. |
| Teacher | Existing synthetic shared fixture printed across three Legal pages. All 120 section occurrences, 66 classroom entries and intact footers verified. |

[Day at 07:40](final-correction/Day-half.pdf) · [Night at 16:40](final-correction/Night-half.pdf) · [Day refusal](final-correction/Day-half55.pdf) · [Corrected Day](final-correction/Day-reported.pdf) · [Teacher](final-correction/Teacher.pdf)

Isolated extraction verified 72 payload files plus MANIFEST.sha256, eight migrations, configuration template, print assets, frontend references, lockfile and external digest. The prior ZIP and checksum are preserved under release/before-final-correction. The replacement SPA-v1.0.0.zip is 1,024,715 bytes with SHA-256 2ea6750668b037a3f7dd59702e051bdc3c1040ad7e0115f1fa12f65caf722495.

## Earlier local v1.0.0 review, 19 December 2026

The owner closed CR-09, P0-02 and P0-03. The [release notes](../release/Release_Notes.md) describe the subsequent Day print failure. No layout changes or full regression runs were made.

| Focus | Evidence |
| --- | --- |
| Section printing | Chrome, Legal portrait. Night passed on one page. Day failed with a 55-character instructor name in six one-hour blocks. An extra warning page appeared and the blocks clipped instructor and room text. Hold official use pending correction and review. |
| Teacher pagination | Three pages, 612 by 1008 points each. All 20 section identifiers occur six times each in the section column. Six common-room entries plus 60 rotating room entries. Twelve full titles, repeated headings and clear footers. The API counted 720 minutes. Physical printing remains open. |
| Backup | spa_dev-20261219-194049-930147.sql, 36,401 bytes. SHA-256 e4356cb2f59483394729fc134eacb59f608825cea1758dcc41ba3fd841c0d946 matched the sidecar and an independent dump. |
| Restore | The old spa_restore_test tables matched the prior 0005 rehearsal backup exactly. Preserved those tables. Restored into unused v100_ names there, remapping constraint names to avoid collisions. The ordered dump matched the transformed source byte for byte across 27 tables, 8 core migrations, 2 curricula with blank snapshots and 4 meetings. This database now contains both rehearsals. |
| Populated recovery | With no live shared groups or populated role histories, a rolled-back spa_test fixture supplied SQL rows to temporary tables in spa_restore_test. Verified three latest roles and copied fields, 12 groups and authorization records, 120 participant/meeting matches, combined and rotating assignments. This supplemental check did not alter the restored copies. |
| Archive | Isolated extraction verified 71 payload files and the internal manifest, external digest, all eight core migrations, frontend references, package lock, configuration defaults, documentation links and assets. The approved footer is JPEG encoded under its .png filename. The renderer detects the actual format. |

Local review ZIP size is 1,021,176 bytes. SHA-256 is 3c0ac1fcb7744fe987e26eb4c429931d3297ddf798736797c4fb53bca2b6d01e.

## Development migration 0007

On 19 December 2026 the configured migration connection selected spa_dev on loopback port 3307. The server UUID matched spa-mysql84. The fresh 34,418-byte logical backup `backups/logical/spa_dev-20261219-192218-620874.sql` matched its SHA-256 sidecar and a second ordered dump. All 26 table definitions and data for every nonempty table were present. A final comparison still matched immediately before migration.

The only pending migration was core 0007. The 0006 model columns, constraints and meeting relationships passed preflight. Two curricula and four meetings existed. There were no shared sessions, participants or role histories. The first comparison after migration stopped because it compared a filtered Python list with an unfiltered result tuple. An independent comparison of ordered SQL data against the verified pre-migration file confirmed preservation of every original row, including the six snapshot fields and three references per curriculum. The only added rows were the migration entry, the authorization content type and its four default Django permissions.

Verified the 27-table result, empty authorization history, enforced session type and common-room CHECK, nullable common room, classroom and Director foreign keys and unique rotating-room pair. No migration remained pending at this checkpoint. The later Stage F label-only file is recorded below.

## Stage F Admin usability

CR-T14 passed in 19.908 seconds on the isolated spa_test database at core 0007. Only `core.stage_f_admin.AdminReview.test_cr_t14_lists` ran. The Django Admin system check reported zero issues. Synthetic rows were removed by their fixture IDs. No full regression suite or PDF test ran.

- Opened list and detail pages for all 17 core models. Verified descriptive labels, corrected plurals, searches, selected filters and exclusion of raw configuration markers.
- Verified superuser view-only controls on all 12 protected models. Direct add, change and delete returned HTTP 403 for the four newly registered histories. Bulk deletion preserved those records. CR-T13's future expectations were updated to reflect registration without rerunning that case.
- Doubling the fixture rows did not increase query counts for meetings, sessions, participants or authorization lists. Both combined and rotating assignments displayed their correct rooms.
- The owner accepted CR-08. Under separate authorization the migration account applied only 0008_admin_plural_labels to spa_dev on spa-mysql84. Both metadata operations emitted no executable SQL. All 26 tables outside django_migrations retained identical definitions and checksums. The migration record is present and the pending plan is empty. spa_test was outside this authorization.

## Stage G documentation review

CR-09 reconciled the [reference inventory](../P0_Review.md) and [operational checks](../Pre_Deployment.md). No regression tests or new institutional approvals are claimed. The owner accepted Stage G, P0-02 and P0-03.

Synthetic screenshots show [meetings](stage-f/meetings.png), [sessions](stage-f/shared-sessions.png), [participants](stage-f/participants.png), [Makers](stage-f/makers.png) and [authorization history](stage-f/authorization-history.png).

**Outstanding final release verification.** [Large-group PDF pagination](../design/PDF_Output.md#final-release-review) is pending.

## Stage E shared teaching

CR-T15 passed in five focused cases on the existing isolated MySQL spa_test at core 0007. The four API cases use Django TestCase. The fifth uses synthetic fixtures, headless Chrome, Playwright and the Vite build. See `backend/core/stage_e_tests.py` and `scripts/stage_e_browser.cjs`.

| CR-T15 case | Verified result |
| --- | --- |
| Rotation, workload and output | Three distinct sections each consumed 270 of 300 LEC minutes. An independent one-minute conflict in each assigned room was rejected. Teacher workload was 270 minutes for both arrangements. Checked published-only teacher HTML and section print data for rooms and times. Dissolution retained one independent meeting and updated publication. |
| Authorization and atomicity | Rejected anonymous, unsigned, tampered, replayed and stale proposals, duplicate or incompatible assignments, lunch, operating-hour and balance violations. A new room conflict invalidated confirmation. An injected write failure rolled back the group, meetings and audit event. |
| Independent conversion | Rejected partial overlap, instructor, component and semester mismatches. Preview left the source independent. Confirmation retained its ID and recorded Director, authorization time and assignments. |
| Edited meeting | A changed independent source invalidated a pending review. Fresh confirmation moved it to an exact existing booking without duplicating the meeting. |
| Director workflow | Cancel sent no write and preserved the form. Verified rotating conversion, combined edit, group deletion, manual creation, adding/removing a section and retained audit history. |

The initial browser run timed out selecting the instructor field during manual creation. After an explicit accessible label and layout adjustment, the affected case passed in 18.407 seconds. The two conversion checks passed in 1.244 seconds after support for moving an edited meeting. Targeted frontend lint and build passed. Prior shared-session test helpers now use review and confirmation. No unrelated suites ran. Print verification covered rendered HTML and section input data, without a physical printer or new PDF approval.

[Combined review](stage-e/combined-review.png) · [Rotating review](stage-e/rotating-review.png) · [Shared editor](stage-e/edit-rotation.png)

## Stage D availability and conflicts

CR-T06 through CR-T08 passed in 33.844 seconds on the existing isolated MySQL spa_test using the production frontend build, headless Chrome, Playwright and a local Django server. The cases used synthetic records and fixture-specific cleanup. Targeted oxlint on App.jsx, MeetingEditor.jsx, AvailabilityGrid.jsx and availability.js and the Vite production build passed. No other suite or standalone login check ran.

| ID | Evidence |
| --- | --- |
| CR-T06 | Anonymous availability request denied. Instructor shading appeared on selection, included Draft and Published bookings, switched with the instructor and excluded another semester. The edited row and an authorized shared peer were excluded. The shared meeting stayed read-only. |
| CR-T07 | A 09:11–09:49 block occupied exactly 38 minutes. An 18:42–19:27 block displayed 18 minutes inside Day hours. The full interval and an evening-only booking appeared below the grid. Outside bookings still blocked overlaps. Both touching boundaries were allowed and a one-minute overlap blocked saving. Checked both selection orders, seven lunch cells and horizontal scrolling at 390 px. |
| CR-T08 | Instructor, room and section warnings linked to weekly dialogs. Closing preserved the edit. A deliberately stale preview allowed one PATCH through to Django, which refused it with HTTP 400. The refreshed warning disabled Save. Stored meetings and publication status were unchanged. |

The prior CR-T10 browser script now expects the Friday booking conflict to block submission in the editor. CR-T08 covers the server rejection when the browser has stale data. CR-T10 was not rerun.

## Stage C meeting editor

Only CR-T09 through CR-T11 ran. All three passed in 30.390 seconds using headless Chrome, Playwright, the Vite production build, a loopback Django server and synthetic fixtures on the existing MySQL spa_test at core 0006. The runner uses signed-cookie test sessions and removes its own fixture rows without flushing the database. See `backend/core/stage_c_browser.py` and `scripts/stage_c_browser.cjs`. Targeted oxlint on App.jsx and MeetingEditor.jsx and the frontend production build passed. No Stage A or B suite was repeated.

| ID | Verified behavior |
| --- | --- |
| CR-T09 | All six saved values reopened. The calculated end and balance updated for a 31-minute draft. Cancel restored the saved values on reopening. A shared meeting opened read-only. No meeting mutation requests occurred. |
| CR-T10 | Excess LEC minutes, lunch overlap, outside hours and another booking were rejected. A one-minute shift overlapping the original interval used the full remaining balance and kept publication. Changing instructor, room, day, duration and component preserved row IDs, credited the old component and returned the incomplete schedule to Draft. |
| CR-T11 | With an unsaved time change the confirmation identified the original interval. Dismissal sent no request. Confirmation sent exactly one DELETE, restored 75 LEC minutes, preserved LAB and shared meetings and returned the curriculum to Draft. |

## Stage A shared-session verification

Five selected P4SchedulingTests passed in 12.749 seconds on the existing isolated MySQL spa_test at core 0006. The runner used the verified connection directly without creating or destroying a database. No other suite ran. The following supplementary identifiers preserve the original TC identifiers.

| ID | Test | Verified result |
| --- | --- | --- |
| CR-T01 | test_cr_t01_different_sessions | A move into another group was refused. Two separate authorized groups with identical physical details still conflicted. |
| CR-T02 | test_cr_t02_authorized_group | Valid peers shared one interval. An ordinary conflicting POST could not claim a session ID. |
| CR-T03 | test_cr_t03_invalid_relationships | Resource, interval, component, authorization and membership mismatches failed closed. Inconsistent group removal and a possible legacy meeting deletion were refused. |
| CR-T04 | test_cr_t04_participant_validation | Duplicate participants, mixed semesters and mismatched components were rejected. Both unique database constraints rejected duplicate rows. |
| CR-T05 | test_cr_t05_group_lifecycle | Individual changes were blocked. Lunch and excess minutes were rejected. Injected failures rolled back edits and deletes. Retained meeting IDs, participant replacement, minute balances, publication changes and unrelated LAB rows were verified. |

The owner accepted CR-01 and CR-02. No Stage A tests were repeated for migration or Stage B.

## Development migration 0006

On 19 December 2026 the local server UUID matched spa-mysql84 on port 3307. The fresh spa_dev backup `backups/logical/spa_dev-20261219-160600-288643.sql` (33,445 bytes) matched its SHA-256 sidecar and an independent dump. Another comparison immediately before migration confirmed unchanged contents. All 26 InnoDB tables were present. No restore was performed.

The only pending migration was core 0006. Two curricula and four meetings existed with no orphan meeting references, shared sessions or participants. After application, every original column value in every existing row matched the pre-migration snapshot. Only the migration log gained a row. The nullable foreign key references the shared session primary key, all four historical links remain NULL, both composite unique indexes have the expected columns in order and no migration remains pending.

## Stage B Admin verification

Only CR-T12 and CR-T13 ran on the existing isolated spa_test with core 0006 and restricted runtime credentials. Both passed in 6.657 seconds. Django's Admin system check reported zero issues.

| ID | Test | Verified result |
| --- | --- | --- |
| CR-T12 | test_cr_t12_admin_scheduling | A superuser could view eight protected model types across both tests. Scheduling add, change and delete requests returned 403. Bulk deletion preserved rows. Session membership, meeting times, copied balances, publication and calendar controls remained protected. Room creation form access remained available. |
| CR-T13 | test_cr_t13_admin_signatories | Populated and blank curriculum snapshots, references and legacy Signatory rows remained unchanged. Maker, Checker and Approver had no registered write URLs and all latest records remained intact. CR-T14 verifies the subsequent read-only registrations and write refusals. |

## P0 evidence review, 19 December 2026

Documentation review only. No tests were run for this reconciliation. Original expectations below are traceability records. Historical pass results apply only to the checks described.

| Scope | Existing evidence and limits |
| --- | --- |
| P0-01, TC-17 to TC-27, TC-37 to TC-38 | Positive minute durations and unequal splits are allowed. The server sums each component independently and excludes the edited row. Existing minute and lunch tests cover boundaries. No dedicated unequal multi-day run is claimed. |
| P0-02, TC-36 to TC-38, TC-44 to TC-54, SCH-04 | CR-T01–05 cover shared identity and transactional integrity, CR-T06–08 availability and conflicts, CR-T09–11 meeting changes, CR-T12–14 Admin protections and usability, and CR-T15 combined and rotating assignments. Version 1 accepted. |
| P0-03, TC-43, PDF-01, PDF-02 | Both designs approved. P5-S and P7 evidence covers snapshots and print behavior. Test identities and layout approval cannot establish personnel authority. Confirm current signers privately before deployment. |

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
| TC-42 | On the authorized LAN, verify that Log in sits at the right of the public header and receives keyboard focus first. No New, edit or delete controls appear. See the [Decision Log](../requirements/Decision_Log.md#public-interface-reconciliation-20-december-2026). |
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

**P0 acceptance clarification.** No class or shared session may overlap 12:00 to 13:00. A meeting ending at noon or starting at 13:00 does not overlap lunch. Five consecutive teaching hours are permitted. The owner confirmed no additional fixed maximum meeting duration. See the focused lunch checks below.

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

## CTU campus configuration extension — Nad, 28 December 2026

| Check | Isolated result |
| --- | --- |
| Django core tests, including new configuration API coverage | 84 passed; 2 skipped |
| Skipped real workbook / concurrent row-locking test | Private workbook unavailable; row-locking test requires a capable database backend (MySQL) |
| Upgrade from core 0008 with synthetic legacy rows | Preserved unit/hour snapshots, old term labels and campus heading; seeded defaults; left existing program links unassigned |
| Frontend unit tests, lint, production build | 50 passed; lint and build completed |
| Chromium campus settings controls against temporary Django/SQLite | School identity and rates saved; Day/Night add/edit/cancel; department/program/term/break CRUD; referenced-record protection; curriculum program assign/unassign; persistence; no page errors |
| Chromium Day/Night print rendering | Configured header and term, logos, timetable cells, signatory rail and Legal-page width verified with synthetic data |
| Production MySQL migration, physical printing and institutional acceptance | Not performed |

No school database, credentials, private reference files, deployment environment,
or main branch was changed by this QA process.

## Standalone programs (core 0013)

| Check | Isolated result |
| --- | --- |
| Upgrade from 0012 on synthetic SQLite data | Compared all 27 remaining core tables, including program IDs and curriculum links. Published schedule print data matched. Restoring a recycled draft preserved its program. |
| Programs API | Code and title required, duplicate codes rejected, linked programs protected, retired department routes unavailable. |
| Chromium against Django with SQLite | Added and edited a program, cancelled an edit, linked a curriculum, viewed usage, checked blocked removal and reloaded. At 390 px, added, searched and removed an unused program. No department requests, page errors or server errors. |
| Automated checks | 122 Django tests passed. Two skipped for the private workbook and database locking. All 91 frontend tests, lint and production build passed. |
| Campus MySQL upgrade | Pending local verification with a protected backup. |
