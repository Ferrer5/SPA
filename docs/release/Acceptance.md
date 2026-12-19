# Acceptance history through v1.0.0

Development and corrections are owner-approved. The new archive awaits local review. See [release notes](Release_Notes.md).

On 19 December 2026 the owner approved the P7-01 local rehearsal, both PDF designs and the P7-02 release package. P7 is closed. No school device or service was changed.

## Local acceptance rehearsal

One complete Chrome 158 rehearsal used the production React build with a loopback Django live server, Python 3.13.7, Django 6.1.4 and MySQL 8.4.13. The sole database for P7 was the pre-existing disposable spa_test, verified empty of application data before and after. No user data is packaged.

- A synthetic director logged in, added a school year, a teacher, two rooms and Day class settings. Subjectcodes preview and import accepted all 98 subjects from the authorized workbook.
- The director explicitly selected the second semester and created a section for 40 students. Three synthetic signatory relationships were saved. Six subjects totaling 14 units were assigned eight meetings, 20 hours in total. Remaining LEC and LAB balances reached zero.
- Publication, logout, both public detail views and both print paths succeeded. The section output had no layout warnings. The first teacher export separated the footer. Print spacing was corrected and only that design was rendered again from the same rehearsal data. Both reviewed documents are one Legal page at 612 by 1008 points. No physical printing was performed.
- Four initial targeted checks passed for semester lists, director creation, detail and print isolation, active publication status and draft removal. The affected teacher test passed again after the footer correction. One further test passed for partial LEC and LAB balances and three frontend formatting examples passed. The final production build and targeted lint passed. The entire workflow was not repeated after the footer and balance display changes.
- Prior P6 evidence includes 45 backend tests, two frontend tests, browser checks and a 26-table recovery comparison. Six targeted patch checks passed after updating Django and python-dotenv. HSTS was deferred until administrator confirmation of HTTPS. OPS-02 requires authorized school LAN verification.

## Release review corrections

One targeted creation test passed on the isolated test database. It checked invalid and missing signatory values, valid defaults, atomic rejection and preservation of blank historical snapshots. The package includes sanitized SRS, ERD, UI/UX and PDF design documentation. No full regression suite was repeated.

## Acceptance record

| Decision | Status |
| --- | --- |
| Approved Program by Section design | Owner approved |
| Teacher print design | Owner approved |
| P7-01 local acceptance rehearsal | Owner approved |
| Physical institutional print sign-off | No separate sign-off recorded |
| P7-02 local release package | Owner approved |
| School installation or distribution | No authorization |

## Lunch validation update

This build follows the original P7 acceptance. The backend rejects lunch overlaps on creation, editing and shared scheduling. Five targeted tests passed, including exact boundaries, preservation of rejected edits and atomic rejection of shared sessions. A read-only audit found no existing lunch overlaps. No records were rewritten.

The owner confirmed minute-level scheduling, unequal splits and no additional fixed meeting limit. The exact deadline and official expansion of SPA are deferred. Version 1 development accepted. Verify current personnel and titles privately before official use. Sample identities confer no authority.
