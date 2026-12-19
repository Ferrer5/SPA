# SPA System Analysis and Design, version 1

**Owner accepted · 19 December 2026 · 34/34 tasks complete (100%)**

The [roadmap](SPA_Development_Roadmap.md) records 23 original P1–P7 tasks, eight P5-S extensions and all three P0 tasks complete. Prior phase approvals stand. See the [subsequent release verification](testing/Test_Matrix.md) for the local archive and print findings.

## Closure decisions

| Task | Finding | Remaining action |
| --- | --- | --- |
| P0-01 | Complete. All scheduling questions have decisions. The roadmap permits non-blocking answers to wait. | Keep the exact deadline and official expansion of SPA deferred until further notice. Retain the before-second-semester target. |
| P0-02 | Owner accepted version 1. | Track subsequent release findings separately. |
| P0-03 | Owner accepted the references and role controls. | The owner moved confirmation of actual names and positions to [pre-deployment verification](Pre_Deployment.md). |

## Implemented system

The [SRS](requirements/SRS.md) preserves UC-01 through UC-10. The [Test Matrix](testing/Test_Matrix.md) preserves TC-01 through TC-57 and supplementary checks. The [ERD](design/ERD.md) maps the 16 core tables at 0006 and the authorization history added at 0007. The [interface review](design/UI_UX.md) distinguishes screens from original wireframe targets.

| Use cases | Data flow and controls |
| --- | --- |
| UC-01, UC-02 | React visitors choose a published term, search section or teacher schedules and open term-specific print views. Django filters public results by publication status. Drafts remain private. |
| UC-03 | Django session authentication and CSRF protection guard management writes. The director permission checks authenticated, active staff with superuser status. A single director is the operating model. |
| UC-04 to UC-07 | Maintain consecutive school years, first and second semesters, teachers, rooms and subjects. The approved workbook source is Subjectcodes with 98 records. The import tool also supports mapped CSV and Excel previews. Confirmation is atomic. PE and PATHFit remain distinct. |
| UC-08 | Select a term explicitly. Save the section, class type, adviser and required role snapshots. Selected subjects retain copied codes, titles, units and hours. Preparations count distinct codes. |
| UC-09 | The director plots manually. Django calculates end time and checks active resources, time bounds, component minutes and conflicts in transactions with row locks. Shared creation writes a session, participant links and individual meetings. |
| UC-10 | Publish when each copied component allowance is exactly scheduled. Complete edits remain visible. Incomplete edits return the section to Draft. Conflicts block a save. |

### Scheduling decisions

Day runs 07:00–19:00 and Night 16:00–21:00 Monday through Sunday. Lunch excludes any overlap with 12:00–13:00, allowing exact contact at either endpoint. Five consecutive teaching hours are permitted. There is no extra fixed limit per meeting, midyear semester or fixed room capacity requirement.

Each LEC unit provides 60 weekly minutes and each LAB unit 180. Instructors may differ. Durations of at least 30 whole minutes can vary across days. For example, a 120-minute LEC allowance can be divided into 45 and 75 minutes on different days if each interval passes all checks. Edits exclude the original meeting from the balance. Draft and Published bookings in the same semester and day conflict on intersecting intervals sharing an instructor, room or curriculum. Touching intervals are permitted. An exemption requires the same authorized session ID, instructor, semester, component, day and exact interval. Each linked meeting must match its participant, section, subject and applicable room.

### Institutional references and printing

The [reference inventory](requirements/Decision_Log.md) identifies the protected analysis, workbook, samples, approved BIT-CompTech-1A reference, corrected design and images. The [two approved designs](design/PDF_Output.md) use browser print on Legal portrait with the CTU and Bagong Pilipinas marks and footer. The section print retains the Day or Night grid and summary. The teacher print lists published meetings chronologically for one semester without a signature rail.

| Available evidence | Status and use |
| --- | --- |
| University logo, Bagong Pilipinas logo and institutional footer | The three PNGs in the [protected inventory](requirements/Decision_Log.md#protected-references-for-p0-03) are approved print assets. Preserve runtime copies separately from private sources. |
| Program by Section | Private BIT-CompTech-1A.pdf and corrected pdf-design files govern the owner-approved design. The earlier sample and campus photo are supplementary. |
| Teacher Schedule | Owner-approved separate [layout and sample](design/PDF_Output.md) backed by teacher_schedule.html. Large-group pagination and physical sign-off remain open. |
| Subject_Codes.xlsx | Private workbook. Subjectcodes is the approved institutional sheet. The rehearsal confirmed 98 records. |
| SPA System Analysis and Design (2).pdf | Private original draft retained alongside the reconciled specification. No final institutional endorsement or official expansion inferred. |
| Current signers | Private operational confirmation outstanding. No identities inferred from samples. |

| Section print order | Editable name default | Initial position if no prior position exists |
| --- | --- | --- |
| Top, Approved | Latest Approver | OIC-Campus Director |
| Middle, Certified True & Correct | Latest Checker | Dean of Instruction |
| Bottom, Prepared by | Signed-in full name, then latest Maker | OIC-Campus Director |

Manual entry supplies missing values. New schedules require all six valid values. Creation atomically reuses normalized name and position pairs or inserts them, moves the unique latest status per role and stores protected references and copied values. Cancellation and failed creation leave history unchanged. Section prints read the copies. Historical blanks and legacy Signatory records remain intact. No identity or signature is inferred.

### Security, recovery and operating limits

[P6 operations](P6_Operations.md) and the [acceptance record](release/Acceptance.md) document local evidence. Secrets come from configuration, debug defaults off and the dependency follow-up recorded a clear repeat audit at that checkpoint. The development backup covered spa_dev separately. Recovery used spa_restore_test exclusively. Isolated fixtures covered populated role histories and snapshots absent from the source. Preserve the earlier recorded LEC overages on curricula 5 and 6 pending separate authorization. The lunch audit found no violations.

## Reconciled differences

**Corrective follow-up.** Stages A–G are accepted (9/9). Original progress is 34/34. The subsequent [local release review](release/Release_Notes.md) records the Day print correction and fit limits.

1. **Shared conflicts.** Stage A corrected the original independent membership checks. Stage E preserves common authorized identity and exact interval checks. Rotating participants must match their own assigned rooms. A combined group uses a single common classroom.
2. **Scheduling interface.** Stages C and D cover individual edits, availability and conflict inspection. The owner accepted the Stage E shared editor and Director confirmation workflow. Classrooms remain occupied throughout. The teacher schedule counts each shared commitment once. Verify large-group teacher PDF pagination during final release review.
3. **Administration.** Stage B blocks direct changes to sensitive records even for superusers. Stage F retains those protections with readable lists, search, filters and read-only histories. [CR-T14](testing/Test_Matrix.md#stage-f-admin-usability) covers the revised registrations. Core 0008 on spa_dev changes plural labels only.
4. **Release documentation.** Working guides now describe both session types and the grouped teacher row. Earlier P7 archives predate these corrections. The v1.0.0 candidate is for local review only. Keep [operational sign-off](Pre_Deployment.md) separate.

Automatic timetable generation remains deferred. Multiple campuses, schedule versioning and digital signature workflows remain outside scope. School LAN verification (OPS-02), physical print sign-off and HTTPS readiness for HSTS remain operational follow-ups. They do not change the two P0-01 deferrals. No deployment is authorized.
