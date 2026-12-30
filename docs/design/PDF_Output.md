# Print output

## Final release review

**Local pagination passed. Physical printing pending.** See the [Day correction and teacher pagination evidence](../release/Release_Notes.md). Use representative combined classes and rotations with many sections, long room and section labels and enough rows to cross a Legal portrait page boundary. Inspect the saved PDF and physical output at the approved scale. Verify complete section and classroom mapping, one workload interval per shared commitment, readable wrapped labels, repeated headings, intact footers and no clipping, overlap or missing rows. Stage E verified output data and HTML. Stage F did not change or retest the layouts.

Stage E preserves both layouts. The section renderer continues to read each meeting's assigned classroom and full interval. The teacher renderer receives one row per verified shared interval, labeled Combined Class or Rotating Instructor in the existing subject cell. Sections and rotating rooms follow the same order. Only published participants appear. Longer lists wrap in the existing columns. Large-group pagination remains a physical print review item.

## Program by Section

The P5 design uses Legal portrait at 612 by 1008 pt, campus branding, a Day or Night timetable with actual time intervals, saved role snapshots, section totals and footer. The browser renderer uses the reusable program-by-section files packaged in backend/core plus backend/core/program-print.css and backend/core/program-fit.js. It loads the assets in backend/pdf_assets and the configured campus identity, academic term and shift times. The original private reference files remain unchanged. [Rehearsal sample](../testing/pdf-samples/section-p7.pdf).

The current section layout follows the BIT-CompTech workbook. Major shares the top line with Curriculum and Year, and Assignment sits immediately above the seven-day grid. Both are optional. Program remains searchable in the app. The renderer draws the rules in points from the same time fractions as the text blocks. Reference artwork is embedded locally, including the transparent Bagong Pilipinas WebP. Only an exact match to a previously authorized document may use the original layout and artwork for a signed reprint.

## Teacher schedule

[Review the separate teacher PDF](../testing/pdf-samples/teacher-p7.pdf). The Django template backend/core/templates/core/teacher_schedule.html prints active teachers' published meetings in one semester, ordered Monday through Sunday and then by start time. Each row shows day, exact start and end, copied subject code and title, LEC/LAB, section and room. No signature images or role assignments are attached.

The template uses the existing CTU seal, Bagong Pilipinas and institutional footer. Legal portrait, 100% scale, browser headers off and CSS margins are recommended. A repeating table header and reserved footer area allow longer tables to flow. The eight-row review sample fit one page. Larger real-world schedules require print review.

Check semester, teacher, sections, time order, rooms, legibility and page breaks before approval. The owner approved both the teacher and Program by Section layouts. Final physical output remains subject to institutional sign-off.

## Final section print rule

Program by Section must fit one Legal portrait page. Show the subject code, full instructor name and assigned classroom. Keep LEC and LAB in the scheduling interface and omit the extra component tags from section prints. Adjust wrapping and spacing within the original block, with a 6.5 pt minimum. If the information still cannot fit, refuse the schedule and identify the day, time, meeting and reason. Show all issues on screen. Browser printing of a refusal produces a single diagnostic with the first issue and a count when applicable. Never issue a partial timetable, overflow list or continuation sheet. Teacher Schedule retains multi-page printing.
