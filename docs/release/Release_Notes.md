# SPA v1.0.0 local release review

19 December 2026. The owner accepted 34/34 development tasks and 9/9 corrective tasks. This archive awaits release review. Institutional installation, printing and distribution have no authorization here.

## Authorized final release correction

Every individual, Combined Class and Rotating Instructor meeting must last at least 30 whole minutes, including edits and conversions. Start and end times retain minute precision. There is no extra maximum. Weekly LEC/LAB balances remain independent. No migration is needed.

The 55-character instructor name now fits all six one-hour Day blocks with rooms visible. Program by Section must fit one Legal portrait page. Keep the full instructor name, subject code, LEC/LAB label and assigned classroom. Adjust wrapping and spacing within the original block, with a 6.5 pt minimum. If the information still cannot fit, refuse the schedule and identify the day, time, meeting and reason. Show all issues on screen. Browser printing of a refusal produces a single diagnostic with the first issue and a count when applicable. Never issue a partial timetable, overflow list or continuation sheet. Teacher Schedule retains multi-page printing.

In Chrome, a 30-minute Day block fit a normal name at 07:40. The 55-character name required refusal in that shorter Day block. Very long codes, room labels and names may also exceed a block. Fit depends on glyphs, browser fonts and the time interval. Scheduling validity does not guarantee print fit.

Eight targeted API tests and one browser case passed. Of 24 synthetic section PDFs, 17 were complete schedules and seven were expected refusals. All had one Legal page. Teacher pagination remained three pages.

## Local verification

- Chrome used the existing renderers, CSS paper size and backgrounds. All pages measured 612 by 1008 points. Both shifts included long subject titles, three combined and three rotating intervals, three copied role pairs, three preparations, six units and six weekly hours.
- Night fit one page with six visible rooms. The teacher export spanned three pages with repeated headings, wrapped labels and intact footers. No overlapping text or missing rows were observed there. Each group had ten sections. Combined groups shared one room and rotations occupied ten distinct classrooms. The teacher endpoint counted 12 one-hour commitments once each (720 minutes) across 120 participant meetings. The PDF lists intervals without a numeric workload total.
- An isolated recovery compared all 27 tables including 17 application tables through core 0008. An additional temporary synthetic round trip covered populated signatories, copied fields, groups, participants, room assignments and authorization details absent from the original data.

## Changes since P7

The Director can reopen individual meetings, inspect minute-level availability and conflict details, and authorize Combined Class or Rotating Instructor assignments. Linked edits and removals operate on the group. Admin lists protect scheduling and signatory records. The server enforces lunch exclusion and session identity. Migration 0006 links meetings, 0007 adds session types, rooms and authorization history, and 0008 changes administrative plural labels only.

Use [installation](Installation.md), [operations and recovery](Operations.md) and the [pre-deployment checklist](Pre_Deployment.md). Only the compiled frontend directory belongs in the public web root. The exact project deadline and official expansion of SPA remain deferred.
