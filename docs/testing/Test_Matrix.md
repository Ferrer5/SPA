# Test Matrix - Reconciled P0-02 Draft

Preserve TC-01 to TC-57 and extra test IDs unchanged.

## Original TC-01 to TC-57 verification

The original IDs and meanings are preserved. Owner decisions affect only scheduling, public viewing, combined sessions, component instructor assignment and publication expectations.

| TC range | Original expectation preserved |
|---|---|
| TC-01 to TC-06 | Public homepage access, login/logout, protected-save and Back-navigation behavior. |
| TC-07 to TC-08 | School year creation and duplicate/format validation. |
| TC-09 to TC-11 | Subjectcodes import, subject-unit import/calculation and duplicate code rejection. |
| TC-12 to TC-16 | Curriculum student count, duplicate-name, subject selection, empty schedule and used-subject snapshot behavior. |
| TC-17 to TC-27 | Component plotting, teacher shading, conflicts, touching boundaries, second-term isolation, Night grid and day/time selection order. |
| TC-28 to TC-35 | Publishing, public visibility, direct Draft-link protection, live published edits, print, phone layout and teacher deactivation. |
| TC-36 to TC-43 | Conflict View popup, automatic end times, shortened length, first-open curriculum form, subject label, dashboard and public/PDF layout. |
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
| TC-34 | The import recognizes only the `Subjectcodes` sheet and does not map PATHFit 1 and PE 1 as separate subjects. |
| TC-41 | Public and director API separation remains covered. |
| TC-42 | LAN public schedule visibility remains account-free. |
| TC-43 | Public schedules remain Published-only. |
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
| Django system check | Passed |
| Migration consistency | Passed; no missing migrations |
| Django P1 tests | 4 passed on MySQL |
| Frontend test | 1 passed |
| Frontend lint | Passed |
| Frontend build | Passed |
| Public API runtime | `200` for curriculum and teacher routes |
| Management API runtime | `403` while unauthenticated; authenticated director status passed |
