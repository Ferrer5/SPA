# P7 review evidence

19 December 2026. This candidate awaits owner approval of the teacher design, director rehearsal and institutional print sign-off. No school device or service was changed.

## Local acceptance rehearsal

One complete Chrome 158 rehearsal used the production React build with a loopback Django live server, Python 3.13.7, Django 6.1.4 and MySQL 8.4.13. The sole database for P7 was the pre-existing disposable spa_test, verified empty of application data before and after. No user data is packaged.

- A synthetic director logged in, added a school year, a teacher, two rooms and Day class settings. Subjectcodes preview and import accepted all 98 subjects from the authorized workbook.
- The director explicitly selected the second semester and created a section for 40 students. Three synthetic signatory relationships were saved. Six subjects totaling 14 units were assigned eight meetings, 20 hours in total. Remaining LEC and LAB balances reached zero.
- Publication, logout, both public detail views and both print paths succeeded. The section output had no layout warnings. The first teacher export separated the footer. Print spacing was corrected and only that design was rendered again from the same rehearsal data. Both reviewed documents are one Legal page at 612 by 1008 points. No physical printing was performed. The teacher design still requires separate owner acceptance.
- Four initial targeted checks passed for semester lists, director creation, detail and print isolation, active publication status and draft removal. The affected teacher test passed again after the footer correction. One further test passed for partial LEC and LAB balances and three frontend formatting examples passed. The final production build and targeted lint passed. The entire workflow was not repeated after the footer and balance display changes.
- Prior P6 evidence includes 45 backend tests, two frontend tests, browser checks and a 26-table recovery comparison. Six targeted patch checks passed after updating Django and python-dotenv. HSTS was deferred until administrator confirmation of HTTPS. OPS-02 requires authorized school LAN verification.

## Acceptance record

| Decision | Status |
| --- | --- |
| Approved Program by Section design | P5 accepted, preserved in P7 |
| Teacher print design | Awaiting owner review |
| Campus Director rehearsal and institutional print sign-off | Pending |
| Release candidate acceptance | Pending |
| School installation or distribution | No authorization |

Record decisions, reviewer, date and exceptions separately. Resolve outstanding institutional questions about weekend hours, scheduling policies, terminology, deadline and authorized signatory data with the owner. The original analysis remains a draft. Do not infer official assignments from samples.
