# SPA data model, version 1

## Schema through core migration 0007

The [relationship diagram and key constraints](../release/ERD.md) use Django model names. spa_dev is at core 0008 and the last verified spa_test baseline is 0007 with 17 core tables, or 18 entities including Django User in the roadmap counting convention. Stage F's 0008 changes only plural labels. It adds no tables, columns or constraints.

| Group | Core models |
| --- | --- |
| Calendar and catalog | SchoolYear, Semester, ClassType, Teacher, Room, Subject |
| Schedule | Curriculum, CurriculumSubject, Meeting |
| Shared teaching | SharedTeachingSession, SharedTeachingSessionParticipant, SharedSessionAuthorization |
| Settings and legacy data | SchoolSettings, Signatory |
| Independent role histories | Maker, Checker, Approver |

Django uses the core_ prefix and lowercased model names, for example core_curriculumsubject. Logical labels below describe relationships. Curriculum also references Teacher as adviser. The database enforces unique semester/name and curriculum/subject pairs. The API checks minute balances and resource conflicts.

## Existing relationships

- `semesters` belong to `school_years`.
- `curricula` belong to one `semester` and one `class_type`.
- `curriculum_subjects` belong to a `curriculum` and a `subject`.
- `curriculum_subjects` copy subject LEC/LAB units and calculated hours and independently store `lec_instructor_id` and `lab_instructor_id`.
- `meetings` belong to a `curriculum_subject`, with one `instructor`, `room`, component, day and start/end time.
- `teachers` may be assigned independently to LEC and LAB components.
- SchoolSettings provides the print header. Signatory remains a legacy table. The schedule supplies printed signatory values.

## Shared teaching and authorization

In 0007 the session_type defaults to combined for existing single-room groups. A database CHECK requires a common room only for combined classes. Rotating sessions use a NULL common room and each participant has a protected assigned_room FK. The (shared_session, assigned_room) unique pair prevents duplicate rotating classrooms. Combined participants leave this override NULL. Meetings retain their own room for reservation and section printing. Existing 0006 keys remain intact.

SharedSessionAuthorization records an indexed original session ID, protected director FK, authorized_at timestamp, action and JSON details with previous and resulting assignments. The session ID is a historical identifier so a physical group can be deleted without deleting the audit record. No historical actor or time is backfilled.

Use an explicit shared teaching-session relationship rather than relying on coincident meetings:

- `shared_teaching_sessions`
  - shared session identifier
  - authoritative instructor
  - type and optional common room
  - day
  - start time
  - end time
  - component
  - authorization/status
- `shared_teaching_session_participants`
  - shared teaching session
  - curriculum
  - curriculum subject
  - optional assigned classroom for rotating instruction
  - component

Rules:

- One shared teaching session may participate in multiple curriculums only through this relationship.
- At 0005, creation copies instructor, room and times to a Meeting per participant without a direct session foreign key. See the [original finding](../P0_Review.md).
- Stage A core 0006, applied to spa_test and spa_dev, adds an optional protected Meeting.shared_session reference. Each session has at most one Meeting and one SharedTeachingSessionParticipant per curriculum subject, enforced separately by unique pairs. The group API checks correspondence, semester, authorization, component and physical details. Legacy NULL links stay unassigned. No table count change.
- Each participating curriculum subject must retain its own remaining-hour and export accounting.
- Independent overlaps are rejected even if the meetings use the same teacher or room.
- Direct API operations must not create a shared session without authorization or participant validation.

## Independent conflict key

For each meeting, conflicts are evaluated within the same semester and day against overlap with:

- the same teacher,
- the same curriculum, or
- the same room.

Authorized shared-session participants are excluded from independent conflict interpretation only for the participants and physical session explicitly linked together.

## P5-S schema applied in core 0005

Maker, Checker and Approver are separate tables. Each stores id, full_name, position, nullable status, created_at, updated_at, normalized_full_name and normalized_position. A unique pair of normalized fields prevents duplicates within each role. The application collapses whitespace and case-folds values. A case-sensitive CHECK permits NULL or latest. Unique status permits multiple NULL values and at most one latest.

| Role table | Nullable protected Curriculum FK | Copied Curriculum columns |
| --- | --- | --- |
| Maker | maker_id | maker_full_name, maker_position |
| Checker | checker_id | checker_full_name, checker_position |
| Approver | approver_id | approver_full_name, approver_position |

Each person may be referenced by many curricula. Print reads the copied columns only. The migration leaves all earlier references NULL and display fields empty. Legacy Signatory rows have no inferred relationship to curricula.

## CTU campus configuration extension (core 0009)

Each installation uses its own database. There is no tenant/campus foreign key
and no shared database.

| Entity | New fields/relationships | Purpose |
| --- | --- | --- |
| SchoolSettings | id=1, campus_name, school_address | Campus identity; CTU name/acronym fixed; legacy storage retained |
| SchedulingSettings | id=1, lec_minutes_per_unit, lab_minutes_per_unit | Default contact time per unit (60/180 minutes) |
| Semester | name, numeric sequence encoded in existing unique term code | Named academic term within a school year |
| Department | department_code (unique), department_name | Campus department catalog |
| Program | program_code (unique), program_title, department_id | Program belongs to a department |
| Curriculum | optional program_id | Link existing/new sections to programs without inferring an assignment |
| BreakPeriod | class_type_id, break_name, start_time, end_time | Shift-specific prohibited intervals |
| CurriculumSubject | existing copied hour fields become decimal | Preserve old integer hours; support exact whole-minute requirements |

Relationships: SchoolYear 1:N Semester; Semester 1:N Curriculum;
Department 1:N Program; Program 1:N Curriculum (optional for historical rows);
ClassType 1:N BreakPeriod. Institution and conversion records are independent
singletons. Subject code/title and schedule relationships remain unchanged.
