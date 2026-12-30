# Software requirements specification

## Scope and access

SPA serves one school with a single Campus Director. The director manages schedules through authenticated, CSRF-protected sessions. Visitors can browse published schedules without an account on an authorized network. Drafts and management actions require director access. This release has no multi-campus support, schedule versions or electronic approval workflow.

## Functional requirements

| Use case | Required behavior |
| --- | --- |
| UC-01 | Visitors select a published school year and semester, find a curriculum, view its meetings and print its section schedule. |
| UC-02 | Visitors choose a teacher and term. Show and print only the teacher's published meetings in that term. |
| UC-03 | The director signs in and out. Reject unauthorized management requests and limit repeated login failures. |
| UC-04 | Create a unique consecutive school year and its two semesters. |
| UC-05 | Maintain teachers. Preserve historical assignments when deactivating a teacher. |
| UC-06 | Maintain subjects. Preview mapped imports and reject invalid or duplicate records before atomic confirmation. Distinct codes remain independent. |
| UC-07 | Maintain rooms and select active rooms for new meetings. |
| UC-08 | Explicitly select a semester, enter the section details and signatories, and select subjects. A name must be unique within its semester. |
| UC-09 | Schedule each lecture and laboratory component with an instructor, room, day, start and duration. Calculate the end time and validate overlaps. |
| UC-10 | Publish only a complete schedule. Reject conflicting edits and return an incomplete schedule to Draft. |

## Creation and historical data

School Settings supplies the three role assignments for new sections. An unconfigured Prepared by role can use the logged-in director’s name. A curriculum override is local to that section. Signature images are optional, restricted to directors and never served by the public endpoints. Explicit publication approval binds the three image versions to the reviewed content.

After defaults are applied, each role needs a full name and a position. All six fields must contain printable text with at least one letter and fit the 200-character storage limit, including normalized values. Reject missing, blank or invalid assignments before changing role history. Save the schedule, role links, latest selections and copied display values atomically. Historical blank snapshots stay blank. No role or identity is inferred for older schedules.

## Scheduling and output

One LEC unit represents one weekly hour and one LAB unit represents three. Validate separate minute balances, allow independent instructors, and reject overlaps on a teacher, room or curriculum within a semester. Touching times are permitted. Only participants in the same explicitly authorized session may share an interval. Combined Class uses one room. Rotating Instructor reserves distinct rooms throughout. Count the full interval for each section and once for the teacher. Day runs from 07:00 to 19:00 and Night from 16:00 to 21:00 every day, Monday through Sunday. The server rejects creation, edits and shared sessions that overlap lunch from 12:00 to 13:00 on any day. Meetings may end at 12:00 or start at 13:00. An invalid edit preserves the stored meeting, and an invalid shared session creates no participant records. Five consecutive teaching hours are allowed. There is no midyear semester. Room capacity remains flexible. There is no additional fixed maximum per meeting. Every individual, Combined Class and Rotating Instructor meeting must last at least 30 whole minutes, including edits and conversions. Start and end times retain minute precision. Weekly hours may be split unequally across days within the remaining LEC or LAB allowance, class hours, lunch exclusion and conflict rules.

See [data relationships](ERD.md), [interaction design](UI_UX.md) and [approved print layouts](PDF_Output.md).

## Final section print rule

Program by Section must fit one Legal portrait page. Show the subject code, full instructor name and assigned classroom. Keep LEC and LAB in the scheduling interface and omit the extra component tags from section prints. Adjust wrapping and spacing within the original block, with a 6.5 pt minimum. If the information still cannot fit, refuse the schedule and identify the day, time, meeting and reason. Show all issues on screen. Browser printing of a refusal produces a single diagnostic with the first issue and a count when applicable. Never issue a partial timetable, overflow list or continuation sheet. Teacher Schedule retains multi-page printing.
