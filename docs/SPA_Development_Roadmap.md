# SPA: Project Development Roadmap

**Version:** Owner-approved development baseline, 19 December 2026
**Date:** 18 December 2026
**Project:** SPA, a school scheduling system
**School:** Cebu Technological University, Argao Campus, Ginatilan Extension
**Main reference:** SPA: System Analysis and Design (sections 1 to 8, UC-01 to UC-10, TC-01 to TC-57).
**Stack (chosen by the owner):** Django with Django REST Framework, MySQL, React.
**Deadline** Before the second semester. The owner deferred the exact date (DEC-14).

## 0. Changes from version 0.1

Approved by the owner on 18 December 2026:

- One school and one Campus Director. Multi-campus support is removed: no campuses table, no `campus_id` on every table, no CAMP tests.
- Schedule versioning is removed. A schedule has a simple status (Draft or Published) and is edited in place.

Also changed:

- Full-time or part-time faculty, workload rules, audit events and import batch tables are not in the first release.
- The sidebar keeps the three folders from the original request: School Year, Teachers, All Subjects. Rooms are added from the room dropdown, as in the analysis document.
- P0 no longer repeats the analysis, ERD and tests. They already exist. P0 only confirms open questions and collects reference files.
- TC-12 moved from P2 to P3. TC-41 added to P1.
- The default rates are one hour per LEC unit and three per LAB unit. The director can configure both rates.
- LEC and LAB may have different instructors (DEC-06). Each component assignment is independent.
- Independent meetings and explicit instructor overlap approval supersede combined classes under DEC-04.
- The end time is calculated from the hours. The director changes only the length.
- Day or Night is called "class type", not "program type".
- TC-31 and the publishing rule now agree (DEC-11).
- The working loop is Inspect, Reconcile, Approve, Implement. The per-task Test and Commit steps are removed. Tests run only at the phase gates, and nothing is committed unless the owner asks.

## 1. Objective and scope

SPA helps the Campus Director prepare and publish accurate class and instructor timetables for one CTU campus per installation. The director chooses the subjects, assigned teachers, rooms, days and times. SPA calculates required hours, checks conflicts and produces the official **Program by Section** printout. Students and teachers can view only published schedules.

### Current scheduling rules for Nad

- Keep the five manual steps in order. Details → Subjects → Instructors → Schedule → Review. Publishing is a separate director decision. Keep all seven days visible.
- The director may assign one or more instructors to a subject. Each meeting uses one assigned instructor. There is no workload cap or automatic scheduling.
- Each section owns its meetings. Never merge classes, copy a peer's room or move another section during an edit. A default room prefills new meetings in that draft. Moving existing meetings requires a separate review.
- Within a term, overlapping meetings always require different rooms and different sections. If an instructor overlaps, show both classes and require explicit director approval before saving. Check unavailable times, class hours, breaks and each component's remaining minutes again on save and publication.
- Preserve separate section hours and printouts. The instructor timetable shows each class, and elapsed teaching time counts overlapping minutes once. Keep drafts out of public views.

### Reusable teacher subjects on Nad

Use **Teachers → Assign subjects** to save reusable suggestions for any semester. Search the catalog, check several rows and review **Selected** before saving. Distinct subject codes such as CC 112 and CC 112L keep separate selections. A teacher can have many subjects and a subject can have many teachers. Inactive teachers do not appear as suggestions.

In **Curriculums → Instructors**, choose a suggested teacher or any active teacher for each required component. The Director makes the final choice. Adding a suggestion keeps the existing team. **Teachers → ⋯ → Manage section assignments** edits those same draft teams for a specific term. Catalog changes leave existing teams, meetings and overlap approvals intact. Copying a section carries over subject details and hours while clearing the instructors and meetings.

**Upgrade from 0018.** Back up the campus database and run `python backend/manage.py migrate` to apply `0019_freeze_subject_labels`. Update the frontend and backend together. Refresh open tabs before editing or unpublishing. The server checks the values the Director reviewed and asks for a new review when they change.

For older unsigned publications, the migration fills missing subject codes and titles from the catalog at upgrade. The Director sees a warning for these rows because earlier wording cannot be recovered. Signed copies retain their original print data. A new installation starts with a blank campus profile. Enter the campus name and address in Settings.

Subject exports include an optional STATUS column with Active or Inactive. The ten-column template still works. If the import preview flags a formula without a calculated value, recalculate and save the workbook or paste values into the indicated cells before previewing again.

**Upgrade from 0017.** Back up the campus database before applying 0018_published_context. Existing unsigned section schedules retain the campus, program, room labels, class hours and breaks available at upgrade. Older values cannot be reconstructed. Existing signed copies keep their original verification and layout. Unpublishing returns the section to current settings. The Subjects list and official printout keep one row per subject record. Separate codes stay separate, and a subject with both lecture and laboratory components stays in one row.

**Upgrade from 0016.** Back up the campus database before applying `0017_teacher_catalog`. The new catalog starts empty. The migration records the instructor and adviser names available at upgrade for existing publications. Earlier spellings cannot be recovered from the directory. New publications retain the names at publication. Unpublishing returns a section to live names. Signed print protections still apply.

**Upgrade from 0015.** Back up the campus database before applying `0016_independent_meetings`. The migration archives old groups and keeps the original meetings, times, instructors, rooms and publication states. Only verified old links carry forward an instructor approval. A previous same-room collision requires a director to move one class to a free room or time before publishing again. Unpublish the affected section first if needed. Restore the backup to revert this data migration. Earlier stage reports describe historical behavior.

### Baseline workflow

1. Log in as the Campus Director.
2. Open School Year, then Semester, then Curriculums.
3. Add or open a curriculum. Details include the curriculum name, program, student count, class type and adviser. Major and assignment are optional section details.
4. Pick subjects from All Subjects. The system shows total units, hours per week and the number of preparations (counted from the selected subject codes).
5. For each subject, open **Select the Teacher and Schedule**. Choose a teacher, component (LEC or LAB), room, day and start time. The end time is calculated from the hours. The teacher's existing classes appear shaded.
6. Split the required hours across several meetings if needed. The server checks teacher, curriculum and room conflicts in the same semester, day and night.
7. Repeat until every subject has zero remaining hours. Preview, then publish.
8. Visitors open the homepage and view published curriculum and teacher schedules. They can print or save the PDF.

**Core output:** the Program by Section PDF for Day and Night classes. A teacher schedule view is also required.

### In scope

- One director account. No student, teacher or registrar accounts.
- School records: school years, semesters, class types, teachers, rooms, subjects, curriculums, subject assignments, meetings, signatories and header settings.
- Manual plotting with automatic calculations and conflict checks, Monday to Sunday, Day and Night.
- One-time import of the `Subjectcodes` sheet.
- Published-only public view, official PDF, simple backup and restore.

### Out of scope for the first release

Multiple campuses, schedule versions and revision history, audit log, faculty workload rules, enrollment, grading, payroll, attendance, individual student schedules, internet hosting, automatic teacher assignment and automatic timetable generation. Do not assume the name SPA has a known meaning.

## 2. Decisions register

| ID | Decision | Status and position |
|---|---|---|
| DEC-01 | Scheduling approach | Approved. Manual plotting with automatic calculations and validation. Automatic generation is deferred. |
| DEC-02 | Scope | Approved by the owner. One school, one director. Multi-campus and versioning are removed. |
| DEC-03 | Terminology | The Director uses “Curriculums” and “class type”. The public page uses “Curriculum”, “Teachers” and “Shift”. |
| DEC-04 | Instructor overlap | A director can approve specific overlapping meetings in different sections and rooms. Each meeting is managed independently. |
| DEC-05 | Day and night hours | Approved. Day runs from 07:00 to 19:00 and Night from 16:00 to 21:00 every day, Monday through Sunday. |
| DEC-06 | Contact hours and teachers | Campus conversion defaults are 60 minutes per LEC unit and 180 per LAB unit. Keep saved hours when rates change. LEC and LAB can have different instructors. |
| DEC-07 | Public visibility | Approved for authorized LAN use: visitors may view Published curriculum and teacher schedules without accounts. Drafts and management pages remain protected; LAN deployment requires school authorization. |
| DEC-08 | Official output | Approved: include LEC and LAB labels. Follow the latest official PDF and retain logos, header, grid, signatories, summary and footer. Use Legal portrait (8.5 x 14 inches). Public and draft copies have blank signature lines. Authorized director copies follow the signature workflow below. |
| DEC-09 | School policies | No class may overlap lunch from 12:00 to 13:00. Five consecutive teaching hours are allowed. There is no midyear semester. Room capacity remains flexible. There is no additional fixed maximum per meeting. Each meeting must last at least 30 whole minutes, including after an edit. Start and end times retain minute precision. Weekly hours may be split unequally across days within the remaining LEC or LAB allowance, class hours, lunch exclusion and conflict rules. |
| DEC-10 | Import | PE and PATHFit subjects are distinct with independent codes, titles, units and scheduling records. Only the `Subjectcodes` sheet is imported. Preserve all 98 original workbook records and do not invent missing PATHFit records. |
| DEC-11 | Published edits | Edit in place. A save that causes a conflict is refused. If an edit leaves required hours missing, the curriculum returns to Draft and leaves the public view. Changes to a complete schedule show on the homepage at once (TC-31). |
| DEC-12 | Stack | Owner chose Django, Django REST Framework, MySQL and React. React with TypeScript is optional; use what the team knows. Pin versions in P1-01 after checking the environment. |
| DEC-13 | PDF engine | Confirmed browser HTML/CSS print and Save PDF. School host verification remains separate. |
| DEC-14 | Deadline | Before the second semester. Exact date deferred by the owner. |

**Phase 0 gate** See the [P0 review](P0_Review.md) for closure evidence and outstanding confirmations.

## 3. Recommended design

Use an original file-manager style workspace, inspired by the folder navigation in your screenshot. It is not a pixel copy of Google Drive and uses no Google logo or icons. Design for the director's laptop. Public pages must also work on phones.

- **Public homepage** — The header has Log in at the right. Visitors select a published semester, switch between Curriculum and Teachers, search, view meetings by day or print. There are no New, edit or delete controls. See the [public interface design](design/UI_UX.md#public-schedule-reconciliation).
- **Director workspace:** light blue-gray page, white rounded content panel, pill-shaped search bar, rounded New button, sidebar with School Year, Teachers and All Subjects, breadcrumbs, filter chips, list and grid toggle.
- **Curriculum page:** summary at the top (students, adviser, class type, preparations, total units, hours per week). Subject list with teacher, LEC and LAB remaining hours, and the label **Select the Teacher and Schedule**. Warnings use words, not color alone.
- **Scheduling modal:** teacher, component and room fields, and a Monday to Sunday grid. Days and times can be clicked in either order. Colors: gray for the teacher's classes, amber for curriculum or room, light blue for the selection, red border for a conflict, with a legend and a View link that opens a small pop-up. Classes outside the visible rows are listed under the grid. Keyboard use, sticky headings and sideways scroll on small screens.
- **PDF preview:** a print screen with the institutional layout and no dashboard styling.

Produce simple wireframes first: director folder list, curriculum subject list, scheduling modal, public schedule and PDF preview. Check long text, the eight-column grid, narrow screens and keyboard use.

## 4. Data architecture

The [implemented schema](design/ERD.md) at 0007 on spa_dev and spa_test has 17 core tables, or 18 entities including Django User. The labels below describe logical relationships.

| Table | Purpose and key fields |
|---|---|
| user | Django's built-in user. One director account, created from the command line. No sign-up page. |
| school_years | name (unique, for example 2026-2027) |
| semesters | school year, term (1 or 2). Unique per year and term |
| class_types | name (Day or Night), starts_at, ends_at |
| teachers | first name, middle initial, last name, is_active |
| rooms | name (unique), is_active |
| subjects | code (unique), title, LEC units, LAB units, is_active. Total units and hours are computed |
| curricula | semester, optional program, class type, adviser (teacher), name, student count, status (Draft or Published). Unique name per semester. Optional major and assignment are printed on the section schedule |
| curriculum_subjects | curriculum, subject, lec_instructor, lab_instructor, copied LEC and LAB units and hours. Unique per curriculum and subject |
| meetings | curriculum subject, instructor, room, component (LEC or LAB), day of week, start time, end time. Independent meetings require conflict validation |
| instructor_overlaps | Unique ordered meeting pair, approved scope, director, timestamp and legacy session ID when applicable |
| shared_teaching_sessions | Archived groups retained for historical reference |
| shared_teaching_session_participants | Historical participant and classroom links |
| shared_session_authorizations | Original session ID, Director, time, operation and assignment history through dissolution or deletion (0007) |
| signatories | Legacy role, name and position. No inferred assignments. |
| Maker, Checker, Approver | Three separate histories. Each curriculum has three nullable protected links and six copied name and position fields. |
| school_settings | header text, logo files, footer logos, print options |

If the school later wants program names separate from class sections (BIT-CT and 1A), that can be a later change.

### Rules

- Use campus conversion settings to calculate contact hours separately for LEC and LAB. Keep the saved values on selected subjects.
- No. of Preparations = number of selected subject codes in the curriculum. A code with both LEC and LAB counts once. It is read-only.
- There is no additional fixed maximum per meeting. Each meeting must last at least 30 whole minutes, including after an edit. Start and end times retain minute precision. Weekly hours may be split unequally across days within the remaining LEC or LAB allowance, class hours, lunch exclusion and conflict rules. End must follow start.
- Assign one or more eligible instructors per component. Each meeting stores one actual instructor.
- On the same day and term, intervals overlap if `new_start < old_end` and `new_end > old_start`. Adjacent times are allowed. Overlaps for the same room or section always block saving and publishing.
- Instructor approval applies to a specific pair of meetings. Recheck any change to the teacher, section, component, day or interval. A room-only move preserves approval if the new room is free.
- **MySQL has no built-in overlap constraint.** The overlap check must be written in the Django code and run inside a database transaction (`transaction.atomic()`), locking the teacher, room and curriculum rows (`select_for_update`) before checking. The screen shading is only a guide. The server decides.
- Draft and Published meetings both count for conflicts. A meeting being edited is left out of its own check.
- Respect remaining component hours, Day or Night class hours, and the configured breaks.
- Copy subject units into the curriculum when it is selected, so later edits to All Subjects do not change old schedules.
- Publish only when every subject has all its LEC and LAB hours scheduled.

### Technical notes

- Use InnoDB tables and utf8mb4 text in MySQL.
- Django session login with CSRF protection. Limit repeated failed logins.
- Two separate API areas: management (login required) and public (read only, Published schedules only, no drafts).
- The React app is built and served from the same address as the API on the school network. Set the server address and port (for example 8101) in configuration, and allow only the server's address in `ALLOWED_HOSTS`.
- Keep passwords, database settings and secrets out of the repository.

## 5. Roadmap and gates

**34/34 tasks complete (100%).** The owner closed P0-02 and P0-03. All phases including P5-S are accepted. [Operational requirements](Pre_Deployment.md) remain separate.

**Current focus, 21 December 2026** — The public schedules, sign-in and [Director workspace](design/UI_UX.md#campus-director-workspace) await visual review. The [local UI checks](testing/Test_Matrix.md#director-workspace-21-december-2026) are separate from the completed phase gates. Final release acceptance, release regeneration and institutional deployment remain on hold.

### Supplementary corrective roadmap

**9/9 accepted (100%).** The owner closed Stages A–G. See the [local release review](release/Release_Notes.md) for subsequent print findings.

| Stage | ID | Scope | Status |
| --- | --- | --- | --- |
| A | CR-01 | Original group integrity checks | Superseded by DEC-04 in 0016 |
| A | CR-02 | Protect membership, group edits, removal, balances and publication | Accepted |
| B | CR-07 | Protect scheduling and snapshot writes in Django Admin | Accepted |
| C | CR-05 | Reopen meetings, edit safely and confirm deletion | Accepted |
| D | CR-03 | Weekly availability grid and shading | Accepted |
| D | CR-04 | Conflict warnings and schedule inspection | Accepted |
| E | CR-06 | Original combined and rotating group editor | Retired in 0016. See DEC-04. |
| F | CR-08 | Admin labels, columns, search, filters and read-only role and authorization history | [CR-T14 passed](testing/Test_Matrix.md#stage-f-admin-usability). Owner accepted. |
| G | CR-09 | [Reference and signatory reconciliation](P0_Review.md) and [pre-deployment checklist](Pre_Deployment.md) | Owner accepted. |

**Owner-authorized final release correction.** DEC-09 now requires at least 30 minutes. [Print verification](testing/Test_Matrix.md) covers complete one-page output and explicit refusal. Both roadmaps remain closed at 100%.

**Final release review.** Local pagination verified. Physical print confirmation remains open for [large-group teacher PDF pagination](design/PDF_Output.md#final-release-review) using combined and rotating classes. Metadata-only 0008 is verified on spa_dev.

See the [Stage A decision and migration impact](requirements/Decision_Log.md#stage-a-shared-session-integrity), [CR-T01 through CR-T05](testing/Test_Matrix.md#stage-a-shared-session-verification) and [Stage B verification](testing/Test_Matrix.md#stage-b-admin-verification). The owner accepted both P0 tasks after corrective review.

The P7 reconciliation confirmed the protected Program by Section reference, print design, three production images and 98-row Subjectcodes sheet. Remaining P0 items are recorded in the [decision log](requirements/Decision_Log.md). No institutional answer has been inferred from a sample.

DB corrective status: the original SPA data directory is preserved and backed up. The separate official `mysql:8.4` Docker instance completed three verified graceful shutdown/start cycles with persisted data and no MY-013039 recurrence. Existing MySQL services, accounts and unrelated databases remain unchanged.

### P0: Confirm and collect (3 tasks, small)
- [x] P0-01 All scheduling decisions recorded. The owner explicitly deferred the exact deadline and official expansion of SPA. Neither blocks requirements confirmation.
- [x] P0-02 [Version 1 analysis and design](P0_Review.md) reconciled with the implementation. UC-01 through UC-10 and TC-01 through TC-57 preserved. Owner approved this baseline.
- [x] P0-03 Owner accepted the references and configurable signatory controls. Actual names and positions require private verification before deployment.

**Gate:** answers recorded, blockers listed, reference files collected. Do not wait for non-blocking answers.

### P1: Setup and foundation (4 tasks, medium)
- [x] P1-01 Create the repository and folders. Check Python, Node and MySQL on the development computer. Pin versions. Write setup steps that can be repeated. Use a test database.
- [x] P1-02 Create the Django project and migrations for the tables in section 4. Seed synthetic data only.
- [x] P1-03 Director login and logout, protected management API, read-only public API, no sign-up.
- [x] P1-04 React app shell: folder navigation, breadcrumbs, public homepage shell with the Log in button, school year and semester management.

**Gate:** clean install works; migrations repeat on a fresh database; TC-01 to TC-08, TC-41, TC-42.

### P2: Master data and import (4 tasks, medium)
- [x] P2-01 Teachers: add, edit, deactivate.
- [x] P2-02 Subjects and rooms: add, edit, duplicate check, deactivate, hour calculation.
- [x] P2-03 Import subject records from CSV or XLSX with worksheet selection, automatic header suggestions, manual column mapping, standard template download, preview, duplicate/error checks and atomic confirmation. Other sheets can be selected explicitly but arbitrary database-table imports are prohibited. PE and PATHFit subjects remain distinct; missing PATHFit records are not invented.
- [x] P2-04 School settings: class types, header text, logos and signatories.

**Gate:** TC-09 to TC-11, TC-34; import can be repeated without duplicates (IMP-01, IMP-02).

### P3: Curriculum and subject preparation (3 tasks, medium)
- [x] P3-01 Curriculums list per semester with status marks, the first-open pop-up form, adviser dropdown and class type.
- [x] P3-02 Subject picker with search, totals, copied units and the automatic preparation count.
- [x] P3-03 Curriculum page: subject list, progress and the Select the Teacher and Schedule label.

**Gate:** the 8 sample subjects give 25 units, 35 hours and 8 preparations; TC-12 to TC-16, TC-39, TC-40, TC-55 to TC-57.

### P4: Scheduling and conflicts (3 tasks, large)
- [x] P4-01 Server meeting check and remaining-hours calculation (teacher, curriculum, room, class type range, day and night, boundaries).
- [x] P4-02 Accepted scheduling panel with day and time selection, duration and meeting list. See [UI differences](design/UI_UX.md) for original wireframe expectations beyond the delivered panel.
- [x] P4-03 Meeting create, edit and removal APIs, shared session creation and listing, transaction locks and participant accounting. See [review findings](P0_Review.md) for the corrected overlap check and group management.

**Gate:** TC-17 to TC-27, TC-36 to TC-38, TC-44 to TC-54; SCH-02 to SCH-04.

### P5: Publishing and PDF (4 tasks, large)
- [x] P5-01 Publish rules from DEC-11: complete hours required; Draft and Published; return to Draft if hours go missing.
- [x] P5-02 Public homepage, curriculum and teacher schedule views, term selector, search, phone layout. Visitors cannot edit or see drafts.
- [x] P5-03 Program by Section PDF from the approved reference: CTU and Bagong Pilipinas header marks, academic details, merged schedule meetings with code, instructor and room, right signatory rail, subject summary and footer. Legal 8.5 x 14 inch portrait output with Day and Night ranges.
- [x] P5-04 Print/download verification using synthetic Day and Night data: both samples rendered on one Legal portrait page and visually checked. The owner approved the local designs at P7 closure.

**Gate:** TC-28 to TC-33, TC-35, TC-42, TC-43; SCH-05; PDF-01, PDF-02; draft links are blocked; the director accepts printed Day and Night samples.

**P5 approval** was recorded on 19 December 2026. The owner accepted the completed publishing and PDF phase, including P5-S08 and the revised Day and Night samples. No further P5 tests were requested. P7 closure covers the local rehearsal and PDF designs. No physical print sign-off is recorded.

### P5-S Signatory management and PDF review

- [x] P5-S01 Reconcile the legacy Signatory table, creation API, editable form and corrected print design.
- [x] P5-S02 Verify core 0005 on spa_test and apply it to spa_dev with owner approval. Both databases remain on spa-mysql84.
- [x] P5-S03 Reuse normalized role records and enforce a single latest row per table in the creation transaction.
- [x] P5-S04 Provide protected defaults and six editable creation fields.
- [x] P5-S05 Preserve protected references and copied names and positions. Both older schedules remain unassigned.
- [x] P5-S06 Print snapshots in the corrected vertical arrangement on management and published views.
- [x] P5-S07 Verify independent LEC/LAB minute limits on create and edit. Historical exceptions remain unchanged.
- [x] P5-S08 The owner approved the revised [Day](testing/pdf-samples/day-p5s.pdf) and [Night](testing/pdf-samples/night-p5s.pdf) samples on 19 December 2026. Nine targeted MySQL tests passed. Both outputs were visually inspected. Three print tests passed again with the adjusted logo, heavier grid and populated API-created snapshots.

### P6: Hardening and backup (3 tasks, medium)
- [x] P6-01 Implemented and verified. 45 Django tests, two frontend tests and the Chrome workflow passed. All five approved development benchmarks passed when dashboard time starts at authentication completion. Sign-in through dashboard took 3.977 seconds.
- [x] P6-02 OPS-01 verified. The separate spa_dev backup matched all 26 tables after restoration into spa_restore_test. Two synthetic curricula verified populated role histories and snapshots separately.
- [x] P6-03 Security review and [LAN installation and rollback instructions](P6_Operations.md) prepared. Approved local dependency updates verified. Six focused tests passed and both dependency scans returned zero advisories. The HSTS deployment warning remains for administrator review. See [verification results](testing/Test_Matrix.md) and [decisions](requirements/Decision_Log.md) for findings.

**P6 closed on 19 December 2026.** The owner approved P6-01 through P6-03 on the existing verification and OPS-01 evidence. No further P6 tests are required. HSTS (security.W004) remains deferred until the school administrator confirms HTTPS readiness. The owner separately authorized P7 local implementation and packaging. Deployment remains unauthorized.

### P7: Acceptance and release (2 tasks, small)
- [x] P7-01 The owner accepted the local rehearsal on spa_test and approved both the [teacher PDF](testing/pdf-samples/teacher-p7.pdf) and [section PDF](testing/pdf-samples/section-p7.pdf) designs.
- [x] P7-02 The owner accepted the [local release ZIP](../release/approved-P7/SPA-P7-review.zip), including the sanitized SRS, ERD, UI/UX and PDF design guides. See the [acceptance record](release/Acceptance.md).

**P7 closed on 19 December 2026.** The owner accepted both tasks. The [recorded checksum](../release/approved-P7/SPA-P7-review.sha256) identifies the approved package. This approval does not authorize distribution, deployment or changes to school infrastructure.

**Post-approval lunch update.** The [regenerated local ZIP](../release/SPA-P7-review.zip) and [checksum](../release/SPA-P7-review.sha256) include the DEC-09 lunch validation. Five targeted checks passed. The original P7 package remains archived separately. See P0-01 for subsequent owner decisions.

## 6. Tests and progress

Keep TC-01 to TC-57 with the same IDs. Change an expectation only with a written note in the decision log. Extra tests:

| Test | Acceptance criterion |
|---|---|
| SCH-01 | LEC and LAB of one subject may be assigned to different instructors and must not be confused in remaining-hour calculations. |
| SCH-02 | Saturday and Sunday classes, and overlapping Day and Night classes, are checked by actual times. |
| SCH-03 | Two tabs saving conflicting meetings at the same time: only one succeeds. |
| SCH-04 | Reject same-room or same-section overlap. Require explicit approval per pair for an instructor overlap across different rooms and sections. |
| SCH-05 | The director must unpublish a section before editing its meetings. Other sections stay unchanged. |
| IMP-01 | A bad import preview changes nothing. A confirmed import is all-or-nothing and lists row errors. |
| IMP-02 | Importing again does not create duplicates or silently overwrite. |
| PDF-01 | Paper size, fonts, positions, logos, borders, signatories, summary and page fit match the approved template. |
| PDF-02 | The PDF shows the exact meetings, times, units and details, no drafts, and handles long names and many subjects. |
| OPS-01 | A backup restores into a throwaway database and reproduces the same schedule. |
| OPS-02 | Devices on the school network can view published schedules. Edit and draft endpoints stay denied. Nothing is exposed to the internet. |

Track each task as Pending, In Progress, Blocked or Passed. A task is Passed when the owner has checked its working result. The tests listed in each phase gate are run at the end of the phase, not after every task. Record changed files and known problems, and record test results at each gate. Count checked tasks against the 34-task roadmap, including the eight P5-S tasks. The original baseline has 26 tasks. Keep a decision log and a test matrix in `docs`.

## 7. Folder setup and first VS Code session

Create the folder and open it in VS Code (PowerShell):

```powershell
mkdir SPA
cd SPA
code .
```

Suggested structure (documents first; code folders after P0 is approved):

```text
SPA/
  README.md
  AGENTS.md                  # working rules for the coding assistant
  docs/
    SPA_Development_Roadmap.md
    requirements/
      SRS.md                 # the analysis document, version 1
      Decision_Log.md
    design/
      ERD.md
      UI_UX.md
      PDF_Output.md
    testing/
      Test_Matrix.md
    references/              # official PDF, logos; keep private
  backend/                   # Django project (P1)
  frontend/                  # React app (P1)
  scripts/                   # backup and restore scripts (P6)
  .gitignore                 # exclude secrets, school data, backups, temp files
```

Do not commit school data or private PDFs to a repository without permission. Keep originals unchanged and test with made-up data.

### First prompt for VS Code or Codex

> You are working in the new SPA folder. Read docs/SPA_Development_Roadmap.md and the analysis document in docs/references (or ask for its path). The stack is Django with Django REST Framework, MySQL and React. This is a one-school system with one Campus Director; multi-campus and schedule versioning are out of scope. Session 1 only: (1) check the environment without installing or changing anything (Python, Node, MySQL versions, VS Code) and report what is missing; (2) create the folder skeleton and Decision_Log.md from section 2 of the roadmap, marking each decision as confirmed, proposed or open; (3) list the open questions for the professor from P0-01. Do not write application code, create the database, install tools, push or deploy. Stop and wait for owner approval, then start P1. Use Inspect, Reconcile, Approve, Implement. Do not commit or push unless the owner asks. Never change school infrastructure without written permission from the school administrator.

## 8. Definition of success

The Campus Director can import the approved subject list, prepare curriculums, plot every class without conflicts, and publish valid schedules. A student or teacher on the school network can view only published schedules. The director can print one accurate Day or Night Program by Section PDF for each curriculum. Acceptance needs the approved official print sample and passing tests, not only a working screen.

## 9. CTU campus configuration extension

Owner authorized work on branch Nad, not main. The one-school architecture
remains in force: each CTU campus receives an independent installation and
database. The approved settings, migration and relationships are documented in
the decision log and ERD. The same Program by Section and Teacher Schedule
layouts continue to use the configured identity. The generic print renderer
is packaged in backend/core and uses existing repository logos; private school
references are not distributed.

Implementation and QA are a separate extension to the original baseline.
Acceptance requires isolated tests for settings, catalog CRUD, term ordering,
break enforcement, preservation of existing subject hours and both print views.
Production migration, deployment, and owner visual acceptance are not included
in this change.

## Campus Director management actions on Nad

In **School Year**, use the **⋯** menu on the row you want to manage. The **Open**
button selects the first term. **Manage terms** opens any term or edits the
term list. Setting a current year selects its first term on sign-in. Archiving
clears that default and keeps published schedules available. Restoring an
archived year preserves its previous lock setting.

- A year can be deleted when it has no curricula or unavailable periods and
  is neither current nor read-only. Empty terms move with the year.
- Copying a year always copies terms and optionally copies sections as drafts.
  A section copy carries its details, adviser, signatories, subjects and saved
  hours. Bookings, instructor assignments and weekly restrictions stay behind.
- Use **Assign instructors** for lecture and lab before plotting. Meeting
  forms start with those choices. Use the teacher and room actions to transfer
  draft classes. Weekly restrictions apply only to the selected term. Use
  **Review instructor overlap** to check both classes before approval.
- Review the selected draft sections before publishing. Unpublish a section
  to edit it in the director workspace. Reset clears ordinary meetings and
  cannot be undone. Drafts without meetings can be deleted and restored.
- **Activity & recycle bin** displays recent successful changes and allows
  recovery of eligible deleted years and drafts. Restore the year first if
  both were removed. This history does not store schedule versions.
- Use the checkboxes for bulk actions. Print selected sections together and
  use the browser's Save as PDF option for a multi-page Legal document.
  Teacher and room usage reports include drafts and are for director review.
- Unit conversions continue to affect new assignments. Use **Update assigned
  hours** on a subject to review and apply revised minutes to selected drafts.

### Upgrade from 0009

Use the existing administrator backup and restore procedure before upgrading.
The local MySQL container tools in `scripts/spa_backup.py` support `backup` and
`verify-restore` into an empty recovery database. Do not expose database
credentials or restoration commands through the browser.

In the configured backend environment, review `python manage.py migrate --plan`
and apply `python manage.py migrate`. Migration `0010_director_actions` adds
three school year flags and the unavailable period, activity and recycle bin
tables. All existing years start unlocked and unarchived with no default
year selected. Serve the matching frontend build. No new dependencies are
required. Verify the upgrade on an isolated copy of the campus database
before deployment.

### Subject catalog and workbook update (0011)

Back up the current installation, review `python manage.py migrate --plan`,
then apply `python manage.py migrate` and serve the matching frontend.
Migration `0011_subject_subcode` copies each existing subject code into its
new workbook identifier. It leaves saved curriculum data and meetings intact.

Open **Subjects** to see the list. **Add subject** opens the manual form.
Use a row's **⋯** menu to edit it. **Import subjects** opens the file
picker and the **Download standard XLSX template** link. The template and
Excel exports follow this column order.

| A | B | C | D | E | F | G | H | I | J |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SUBCODE | SUBJECT CODE | DESCRIPTIVE TITLE | TOTAL UNITS | SUBJECT LAB | LAB UNITS | SUBJECT LEC | LEC UNITS | LEC hours | LAB hours |

- Fill the yellow cells in B, C, F and H. Use whole units and enter zero for
  an absent component. A mirrors B by default. A separate workbook identifier
  stays in A on export. Forms, subject lists and schedules use B.
- The template has 1,000 prepared rows. D adds F and H. E and G append LAB
  and LEC to the full code, including any existing L. Each row stays separate.
  I and J use the minutes per unit configured when the template was downloaded.
- Use XLSX or UTF-8 CSV with headers in the first row. Choose the desired sheet.
  For older formats, explicitly enable **Use custom mapping** and check the
  source columns. Preview checks duplicates and required values. The current
  campus settings determine the calculated values shown for confirmation.
  **Preview subjects** shows issues beside their rows. **Back to file** keeps
  the current worksheet and column selection. For corrections, choose
  **Change file** and preview again. Canceling a preview saves nothing.
  The final import button shows the number of subjects and saves the entire
  batch together. Wait for confirmation before starting another action.
- Export all or selected subjects for interchange. The ten columns exclude
  activation state, curriculum assignments and bookings. Keep database backups
  separately. Editing the catalog preserves existing schedule snapshots.
  **Update assigned hours** applies current rates to the saved units of the
  selected editable drafts after review.

### School Settings and director lists

Open **School Settings** and choose a tab. The arrow keys switch between tabs when the tab bar has focus.

| Tab | What to do |
| --- | --- |
| General | Edit the campus name and school address. Review signatories in each curriculum’s Details step. The legacy signatory records remain in the database. |
| Programs | Enter a unique program code and a title. Enter the section major on Curriculum details. Search by code or title. Use **⋯** to view linked curriculums or review a removal. |
| Scheduling Rules | Set teaching minutes per LEC or LAB unit. Adjust Day and Night times and manage breaks. **Add class type** appears only when a class type is missing. |
| Academic Terms | Choose a school year, then edit its terms or use **⋯** to open a term’s curriculums. Locked and archived years stay read-only. |
| Signatories | Choose each official and title. Upload, position or remove optional signature images for the three fixed roles. |

Names and titles are copied into new sections. A section override keeps the campus defaults intact. **Without signatures** remains available for physical signing. A signed director copy requires three matching images and explicit authorization at publication. Public printouts always omit images. See the [director guide](release/User_Guide.md#manage-handwritten-signatures).

In Teachers and Rooms, search by name and filter by status. Changing either filter clears the current selection. Select records to reveal bulk actions. The **⋯** menu beside each record contains its secondary actions. On small screens the rows stack with their column labels.

### Director curriculum workflow

Open **Curriculums**, choose the year and term, then open a saved section or select **New curriculum**. A draft reopens at the first incomplete step. Use the **⋯** menu to open a specific step, duplicate a section or manage publication.

1. **Details** saves the section, class type, adviser and print signatories together.
2. **Subjects** allows selection across searches and pages. New selections use the campus conversion rates. Existing selections retain their saved hours. Review affected assignments and meetings before confirming a removal.
3. **Instructors** supports instructor teams and partial draft saves. Choose one assigned instructor per meeting. Scheduled teaching time counts overlapping minutes once.
4. **Schedule** becomes editable after all required components have instructors. Choose a component and an empty slot, or open a saved meeting to edit it. Meetings save individually. Timetables keep Monday through Sunday visible, including empty days.
5. **Review** shows nine checks before publication. Review the curriculum details, subjects, assigned instructors, required weekly hours, instructor conflicts, room conflicts, section conflicts, break period conflicts and signatories. Weekly hours must match separately for each subject’s LEC and LAB components. A matching total can still have an outstanding component.

Use **Review** beside an issue to return to the relevant step. **Recheck** loads the latest saved data. **Preview official schedule** uses the existing print layout. **Publish schedule** opens the final confirmation. Single and bulk publishing recheck the saved data and reject changes made since confirmation was opened. Unpublish before editing a published section.

**Back** retains selections and instructor edits while you work. **Next** validates and saves the current step. After the required details and signatories are complete, use **Save draft** to keep unfinished work. From Schedule or Review it verifies that the draft is current and returns to the curriculum list. Reopening a draft starts at the first incomplete step.

In School Year, Teachers, Rooms and School Settings, **Add** opens a new entry. **Edit** opens the selected record. **Cancel** discards the form without saving. Review linked records before removing an item. Protected records remain unavailable for removal.

When another tab changes a draft, reopen it before retrying the change. Apply the current migrations before using this workflow.
