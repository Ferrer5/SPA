# SPA Software Requirements Specification - Reconciled P0-02 Draft

Primary reference: `../references/SPA System Analysis and Design (2).pdf`

Roadmap: `../SPA_Development_Roadmap.md`

This reconciliation preserves UC-01 to UC-10, TC-01 to TC-57, all phase IDs and all 26 task IDs.

## Reconciled use cases

| Use case | Original meaning from the analysis | Owner-decision reconciliation |
|---|---|---|
| UC-01 | Visitor opens the homepage, chooses a term and views a published curriculum schedule. | Public viewing is account-free on the authorized LAN; only Published schedules are visible. |
| UC-02 | Visitor or Director chooses a teacher and term and views a teacher schedule. | Public visitors see Published meetings only. The Director may access protected management data. |
| UC-03 | Director logs in and logs out. | Session login remains; public UC-01 and UC-02 require no account. |
| UC-04 | Director adds a school year and manages its 1st and 2nd semesters. | Preserve duplicate and consecutive-year validation. |
| UC-05 | Director adds, edits or deactivates teachers. | A used teacher is deactivated rather than deleted. |
| UC-06 | Director adds or edits subjects and imports the Subjectcodes sheet once. | Preserve duplicate and deactivation rules. PATHFit 1 and PE 1 are equivalent; the canonical code remains open. |
| UC-07 | Director adds, edits or deactivates rooms. | Room access may be provided by the room dropdown or a settings page. |
| UC-08 | Director creates a curriculum, supplies details and confirms subjects. | Preserve unique curriculum names per semester and separate class-type data. |
| UC-09 | Director chooses a teacher, component, room, day, time and length for a curriculum meeting. | LEC and LAB instructors are assigned independently. Authorized combined sessions are explicit; independent conflicts block saving. |
| UC-10 | Director reviews and publishes a complete schedule, then may edit it. | Preserve complete-hours and Draft/Published behavior. A missing required hour returns the schedule to Draft. |

## Scheduling rules

- Day meetings use 07:00 to 19:00.
- Night meetings use 16:00 to 21:00.
- Weekend-specific permitted hours remain open.
- A meeting may start on a whole hour and must end after it starts.
- LEC and LAB component hours remain independent. LEC is 1 hour per unit; LAB is 3 hours per unit.
- LEC and LAB may have different instructors.
- Draft and Published meetings both participate in independent conflict checks.
- Independent meetings clash only when they share a teacher, curriculum or room, occur in the same semester and day, and overlap:
  `new_start < old_end AND new_end > old_start`.
- Touching meetings are allowed.
- Authorized combined classes must use the same approved shared teaching session, with participants linked explicitly. A shared room or teacher alone does not authorize the combination.
- The server is authoritative. A direct API request must not bypass remaining-hours, range or conflict rules.
- Provisional DEC-09: lunch is 12:00 to 13:00, no midyear term and room capacity remains within safe occupancy limits.
- Five consecutive teaching hours are allowed. No maximum individual class duration has been confirmed.

## Publication and public access

- Public API routes expose only Published curriculum and teacher schedules.
- Drafts and management routes remain protected.
- LAN access is without accounts for visitors.
- School authorization is still required before the LAN deployment is changed or made available.
- The curriculum returns to Draft and leaves public view if an edit makes required hours incomplete.

## Import reconciliation

- Import only the `Subjectcodes` sheet.
- PATHFit 1 and PE 1 represent the same subject.
- The canonical subject code remains open until the professor confirms it.
- Import remains previewed, validated and confirmed before an all-or-nothing commit.
