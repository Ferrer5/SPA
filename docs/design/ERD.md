# ERD - Reconciled P0-02 Draft

## Actual table count

- Baseline roadmap model: 11 tables.
- `school_settings`: 1 table.
- Independent LEC/LAB instructor fields on `curriculum_subjects`: no additional table.
- Combined-class relationships: 2 tables.
- **Actual reconciled ERD count: 14 tables**.

## Existing relationships

- `semesters` belong to `school_years`.
- `curricula` belong to one `semester` and one `class_type`.
- `curriculum_subjects` belong to a `curriculum` and a `subject`.
- `curriculum_subjects` copy subject LEC/LAB units and calculated hours and independently store `lec_instructor_id` and `lab_instructor_id`.
- `meetings` belong to a `curriculum_subject`, with one `instructor`, `room`, component, day and start/end time.
- `teachers` may be assigned independently to LEC and LAB components.
- SchoolSettings provides the print header. Signatory remains a legacy table. The schedule supplies printed signatory values.

## Combined-class reconciliation

Use an explicit shared teaching-session relationship rather than relying on coincident meetings:

- `shared_teaching_sessions`
  - shared session identifier
  - authoritative instructor
  - room
  - day
  - start time
  - end time
  - component
  - authorization/status
- `shared_teaching_session_participants`
  - shared teaching session
  - curriculum
  - curriculum subject
  - component

Rules:

- One shared teaching session may participate in multiple curriculums only through this relationship.
- The room, teacher and time are stored and validated once for the physical session.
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
