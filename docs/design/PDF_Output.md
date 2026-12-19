# Print output

## Program by Section

The P5 design uses Legal portrait at 612 by 1008 pt, campus branding, a Day or Night timetable with actual time intervals, saved role snapshots, section totals and footer. The browser renderer uses the three program-by-section files under docs/references/pdf-design plus backend/core/program-print.css. These were preserved for P7. [Rehearsal sample](../testing/pdf-samples/section-p7.pdf).

## Teacher schedule

[Review the separate teacher PDF](../testing/pdf-samples/teacher-p7.pdf). The Django template backend/core/templates/core/teacher_schedule.html prints active teachers' published meetings in one semester, ordered Monday through Sunday and then by start time. Each row shows day, exact start and end, copied subject code and title, LEC/LAB, section and room. No signature images or role assignments are attached.

The template uses the existing CTU seal, Bagong Pilipinas and institutional footer. Legal portrait, 100% scale, browser headers off and CSS margins are recommended. A repeating table header and reserved footer area allow longer tables to flow. The eight-row review sample fit one page. Larger real-world schedules require print review.

Check semester, teacher, sections, time order, rooms, legibility and page breaks before approval. The owner approved both the teacher and Program by Section layouts. Final physical output remains subject to institutional sign-off.
