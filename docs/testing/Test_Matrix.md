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
| TC-17 to TC-27 | Schedule and conflict behavior includes Day 07:00 to 19:00 and Night 16:00 to 21:00, as applicable. Weekend hours remain test-fixture placeholders until DEC-05 is fully confirmed. |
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
| SCH-02 | Saturday and Sunday hours and overlapping Day/Night classes are checked only with approved actual times. |
| SCH-03 | Concurrent saves of conflicting meetings allow only one successful independent booking. |
| SCH-04 | Independent overlaps in the same room or with the same teacher are rejected unless explicitly represented by an authorized shared teaching session. |
| SCH-05 | An edit that leaves a Published curriculum incomplete returns it to Draft and removes it from the public view. |
| IMP-01 | Bad import preview changes nothing. A confirmed import is all-or-nothing and lists row errors. |
| IMP-02 | Importing again does not create duplicates or silently overwrite. |
| PDF-01 | Paper size remains pending. Fonts, positions, logos, borders, signatories, LEC/LAB labels, summary and page fit match the approved template once available. |
| PDF-02 | The PDF shows exact meetings and details, with no drafts, and handles long names and many subjects. |
| OPS-01 | A backup restores into a throwaway database and reproduces the same schedule. |
| OPS-02 | School-network devices view only Published schedules. Edit and draft endpoints remain denied, and nothing is exposed to the internet. |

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
