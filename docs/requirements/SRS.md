# SPA Software Requirements Specification - Version 1

Primary reference: `../references/SPA System Analysis and Design (2).pdf`

Roadmap: `../SPA_Development_Roadmap.md`

Reconciled on 19 December 2026 after local P7 acceptance. This specification preserves UC-01 through UC-10, [TC-01 through TC-57](../testing/Test_Matrix.md), the original 26 roadmap IDs and the eight P5-S extensions. The protected source remains unchanged.

## Scope and decision status

SPA serves one school and one Campus Director. The director edits schedules in place. Multi-campus management and schedule versioning are outside scope. Both PDF designs and the local package were accepted. Network deployment requires separate written administrator authorization.

| Decision | Confirmed requirement | Answer still needed |
| --- | --- | --- |
| P0-01 / DEC-05 | Day runs from 07:00 to 19:00 and Night from 16:00 to 21:00 every day, Monday through Sunday. | Resolved. |
| P0-01 / DEC-09 | No class may overlap lunch from 12:00 to 13:00. Five consecutive teaching hours are allowed. There is no midyear semester. Room capacity remains flexible. | Resolved. No additional fixed limit. |
| P0-01 / DEC-14 and terminology | Completion is due before the second semester. SPA is the project name. | Owner deferred the exact date and official expansion until further notice. |
| P0-03 | The reference PDF, branding and workbook are accounted for. The three signatory roles and their editable defaults are defined. | Verify names and positions privately [before deployment](../Pre_Deployment.md). Owner accepted the reference reconciliation. |

The [version 1 review](../P0_Review.md) records the owner-approved baseline. See the [decision log](Decision_Log.md) for protected references and deferrals.

## Reconciled use cases

| Use case | Original meaning from the analysis | Owner-decision reconciliation |
|---|---|---|
| UC-01 | Visitor opens the homepage, chooses a term and views a published curriculum schedule. | Public viewing is account-free on the authorized LAN; only Published schedules are visible. |
| UC-02 | Visitor or Director chooses a teacher and term and views a teacher schedule. | Public visitors see Published meetings only. The Director may access protected management data. |
| UC-03 | Director logs in and logs out. | Session login remains; public UC-01 and UC-02 require no account. |
| UC-04 | Director adds a school year and manages its 1st and 2nd semesters. | Preserve duplicate and consecutive-year validation. |
| UC-05 | Director adds, edits or deactivates teachers. | A used teacher is deactivated rather than deleted. |
| UC-06 | Director adds or edits subjects and imports the Subjectcodes sheet once. | Preserve duplicate and deactivation rules. PE and PATHFit subjects are distinct and retain independent workbook codes, titles and units. |
| UC-07 | Director adds, edits or deactivates rooms. | Room access may be provided by the room dropdown or a settings page. |
| UC-08 | Director creates a curriculum, supplies details and confirms subjects. | Preserve unique curriculum names per semester and separate class-type data. |
| UC-09 | Director chooses a teacher, component, room, day, time and length for a curriculum meeting. | LEC and LAB instructors are assigned independently. Combined Class and Rotating Instructor require explicit authorization; independent conflicts block saving. |
| UC-10 | Director reviews and publishes a complete schedule, then may edit it. | Preserve complete-hours and Draft/Published behavior. A missing required hour returns the schedule to Draft. |

## Scheduling rules

- Day runs from 07:00 to 19:00 and Night from 16:00 to 21:00 every day, Monday through Sunday.
- No class or shared session may overlap 12:00 to 13:00. A class may end at 12:00 or start at 13:00, subject to the other scheduling rules. The server checks the resulting start and end times on creation and edit, including when only duration changes. Reject an overlap before writing any shared session, participant or meeting.
- Meeting times are evaluated in minutes. A meeting must end after it starts.
- LEC and LAB component hours remain independent. LEC is 1 hour per unit; LAB is 3 hours per unit.
- LEC and LAB may have different instructors.
- Draft and Published meetings both participate in independent conflict checks.
- Independent meetings clash only when they share a teacher, curriculum or room, occur in the same semester and day, and overlap:
  `new_start < old_end AND new_end > old_start`.
- Touching meetings are allowed.
- DEC-04 permits Combined Class and Rotating Instructor through explicit confirmation of a single shared teaching session. A shared room or teacher alone never authorizes an overlap.
- The server is authoritative. A direct API request must not bypass remaining-hours, range or conflict rules.
- Five consecutive teaching hours are permitted. There is no additional fixed maximum per meeting. Every individual, Combined Class and Rotating Instructor meeting must last at least 30 whole minutes, including edits and conversions. Start and end times retain minute precision. Weekly hours may be split unequally across days within the remaining LEC or LAB allowance, class hours, lunch exclusion and conflict rules.
- There is no midyear semester. Room capacity remains flexible.

## Publication and public access

- Public API routes expose only Published curriculum and teacher schedules.
- Drafts and management routes remain protected.
- LAN access is without accounts for visitors.
- School authorization is still required before the LAN deployment is changed or made available.
- The curriculum returns to Draft and leaves public view if an edit makes required hours incomplete.

## Import reconciliation

- Import only the `Subjectcodes` sheet.
- Preserve all 98 original workbook subject records.
- PE and PATHFit subjects are distinct. PE 1 and PATHFIT 1, if present, use independent codes, titles, units and scheduling records.
- Do not invent missing PATHFit subject records.
- Subject import accepts `.xlsx` and `.csv`, detects/suggests columns and allows manual mapping.
- Excel worksheet selection is explicit. Unmapped columns are ignored.
- Import preview shows records, calculated hours, duplicate codes and validation errors.
- Confirmation is atomic; invalid rows or existing database codes prevent all import changes.
- Import remains previewed, validated and confirmed before an all-or-nothing commit.

## P3 Curriculum reconciliation

- Curriculums are unique by semester and name.
- Student count cannot be negative.
- Selecting an active subject creates copied code, title, LEC/LAB units and hours on the curriculum subject.
- Later edits to All Subjects do not change copied curriculum values.
- Preparations equal the number of distinct selected subject codes.
- Total units equal copied LEC units plus copied LAB units.
- Hours per week equal copied LEC hours plus copied LAB hours.
- The curriculum subject page shows LEC/LAB remaining values and the `Select the Teacher and Schedule` label.

## P4 Scheduling reconciliation

- UC-09 provides a Monday–Sunday availability grid scoped to the selected semester and class hours. Show the director both Draft and Published bookings for the instructor, room and section. Keep complete out-of-grid intervals available for review and validation.
- Exclude the meeting being edited and preserve DEC-04 shared-session checks. Represent precise minutes even within hourly grid rows. Identify busy resources, day and interval in writing. View opens the relevant weekly schedule while retaining the current form. Disable saving during unresolved conflicts and validate again on the server.

- Meeting end time is calculated from start time and duration; the director does not type the end time.
- LEC and LAB instructors are independent; each meeting stores its actual instructor.
- Independent meetings clash on shared teacher, room or curriculum when they overlap on the same semester and day.
- Exact touching times are allowed.
- Meetings must remain within the curriculum class type range.
- Meetings cannot exceed remaining component hours.
- Direct API calls use the same server-side validation as the scheduling UI.
- Combined classes use authorized shared teaching sessions and linked participants; independent overlaps remain blocked.

## UC-09 shared teaching extension (CR-06)

- Two or more distinct sections may share one instructor, semester, component, day and exact interval. No two-section ceiling or additional subject-code equality rule applies. Enforce each selected subject's own copied LEC or LAB allowance.
- Combined Class requires one common classroom. Rotating Instructor requires a distinct classroom for each section, reserved for the whole interval. No rotation timetable is required.
- On an eligible exact conflict, show the current and proposed assignments before authorization. A reviewed independent meeting may be converted in place. Partial overlaps, unrelated resources and duplicate sections stay blocked. Cancel preserves the draft and all stored data.
- Require director-specific review and locked revalidation of each write. Apply all changes or none. Keep linked meetings protected against individual modification. Recheck publication for all affected curricula. Retain authorization history for changes, conversion, dissolution and deletion.
- A 07:00–11:30 class uses 270 minutes in every participant's own balance and 270 minutes once for the instructor. Program by Section shows the section's assigned room and full interval. The teacher schedule groups linked published meetings by session and semester and identifies arrangement, sections and assigned rooms. Never expose draft participants.

## P5-S Schedule signatories

- The Campus Director can edit each full name and position before creating a curriculum. Prepared by uses the signed-in user's full name, falling back to the latest Maker. Certified True & Correct and Approved use the latest Checker and Approver.
- Each role starts with its latest position when available. Initial Maker and Approver positions are OIC-Campus Director. Checker starts as Dean of Instruction. Names without history can be entered manually. After defaults, new curricula require all three names and positions. Each value must contain at least one letter and use printable text within the 200-character limit. Reject incomplete or invalid values before any history changes.
- Creating a schedule atomically reuses or creates each named person by normalized name and position within the role, moves latest status, and stores protected references plus copied display values. Reading defaults, abandoning the form and failed saves leave history unchanged.
- Section prints use only the copied signatory values. Teacher prints omit signatories. Previously unassigned roles remain blank. The vertical order from top to bottom is Approved, Certified True & Correct, Prepared by. Leave space for physical signatures. No simulated signatures or approval workflow.
- A meeting uses the copied component allowance in minutes. Exclude the edited meeting when summing the target component. Unused LEC and LAB minutes cannot be exchanged.

## P6 verification scope

The approved development benchmarks are two seconds for the public homepage, authenticated dashboard and curriculum, one second for a meeting save and five seconds for browser print preparation. Report end-to-end login separately. These local measurements do not establish a school network service guarantee.

OPS-01 requires a development-only backup with an isolated restore and comparison of schedules, meetings, all three role histories and schedule-specific signatory values. Unassigned historical schedules remain unassigned. Use spa_restore_test exclusively for rehearsal. School network changes require written administrator authorization.

## P7 term isolation and teacher print

UC-01 and UC-02 use an account-free semester list derived from Published curricula. The UI loads the newest published term initially, then scopes lists, details and print links to the visitor's selection. Changing the semester closes the open schedule and preserves the search. Switching between Curriculum and Teachers closes the schedule and clears the search. A teacher print requires a valid semester and at least one published meeting for that teacher. Publication is checked on each request.

UC-08 requires an explicit semester on the director form. The selected semester in the URL controls the saved curriculum. All copied schedule data remains scoped to that curriculum. LEC and LAB remaining time uses minute differences for partial hours.

The owner approved both the teacher print and Program by Section layouts. The approved Program by Section renderer, page geometry and assets remain unchanged. See [print details](../design/PDF_Output.md).

## Final section print rule

Program by Section must fit one Legal portrait page. Show the subject code, full instructor name and assigned classroom. Keep LEC and LAB in the scheduling interface and omit the extra component tags from section prints. Adjust wrapping and spacing within the original block, with a 6.5 pt minimum. If the information still cannot fit, refuse the schedule and identify the day, time, meeting and reason. Show all issues on screen. Browser printing of a refusal produces a single diagnostic with the first issue and a count when applicable. Never issue a partial timetable, overflow list or continuation sheet. Teacher Schedule retains multi-page printing.
