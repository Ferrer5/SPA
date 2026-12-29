# SPA interface and interaction design, version 1

## Opening transition

Opening or refreshing the page shows the calendar mark, SPA Scheduling System and CTU Ginatilan, then fades into the current view over 1.15 seconds in total. Schedule requests and the session check start immediately. Slow requests keep their existing skeletons visible after the fade. A click, tap or keyboard focus dismisses the introduction early. Reduced motion skips it. Switching pages, signing in and signing out do not replay it.

## Campus Director workspace

On page load the header shows an account placeholder while the app checks the existing Django session. A verified Director sees the workspace skeleton while records reload, then **School Years**. An expired or missing session leaves the visitor on public schedules. If the check or workspace request fails, **Retry session** repeats the check. The app does not store a password or a login flag in browser storage.

After authentication, **School Years** opens with shortcuts showing the numbers of active teachers, subjects and rooms. Each shortcut opens its record list. The lists include inactive records and support case-insensitive search. Teachers are searchable by displayed name, subjects by code or title, and rooms by name.

The sidebar remains available in each section. Its current item has a dark blue background, gold icon and programmatic current-page indicator. At 900 CSS pixels and below, **Menu** opens the same seven destinations. Escape closes it. Keyboard navigation moves focus to the new page heading. Refreshing or navigating by mouse or touch leaves the heading unfocused. Pointer clicks hide the typing caret on static text while editable fields retain it. Keyboard navigation restores the normal browser caret and focus indicators.

**Curriculums** places the semester selector and existing sections above the creation form. Text badges distinguish Draft and Published. Selecting a section opens its catalog, selected subjects and component balances. **Select the Teacher and Schedule** moves focus to the editor. The availability grid and saved meetings can scroll horizontally within the page.

In **Subject Import**, **Choose File** opens the system file picker. The filename wraps beside the upload button or below it on screens up to 480 CSS pixels wide. The selected worksheet remains selected when its column suggestions arrive. Changing the file, worksheet or mapping clears the previous preview. The Director must review the current preview before confirming.

**Preview** becomes available after the file or worksheet supplies column names. The preview table shows the source row, subject code and title, LEC and LAB units, calculated weekly hours and validation status. The table scrolls independently on narrow screens and accepts keyboard focus. Row numbers link the error list to the source file. The summary counts only rows marked valid. **Confirm Import** is available only for a nonempty, error-free preview approved by the server. An empty first worksheet leaves the other worksheet choices available.

In **School Settings**, submitting a class type clears the previous message. A rejected name or time range leaves the entries in place and displays the validation error. A successful save resets the class type form.

### Workspace loading states

| Request | Feedback |
| --- | --- |
| Initial records after login | The skeleton reserves space for navigation, the heading, three shortcuts, the school year form and a record. |
| Semester list or opening a curriculum | Placeholder rows appear below the semester selector until the request completes. Switching semesters cancels an outstanding section opening. |
| File analysis and import preview | Placeholder fields or rows and a progress message appear. The file and mappings are locked while the request runs. |
| Meetings or shared-session participants | Placeholder fields occupy the editor. |
| Availability check | A grid placeholder replaces the previous bookings. The individual Save button stays disabled until current availability is known. |
| Shared-session review | The dialog shows placeholder rows until the server returns its review or an error. |

Loading messages use a status region. Decorative placeholders cannot receive focus. The shimmer and entrance animations respect reduced motion. Already loaded records display immediately on navigation.

## Django Administration

The director can inspect the [meeting list](../testing/stage-f/meetings.png) in weekday and start-time order, search by subject, instructor, section or room and narrow results by semester or component. [Shared sessions](../testing/stage-f/shared-sessions.png) pair each section with its room. [Participants](../testing/stage-f/participants.png) show their own room or the group's common room.

Maker, Checker and Approver list names, positions, latest indicators and creation and update times. Authorization history lists session identifiers, actions, arrangements, affected sections, authorizing accounts and timestamps. Open a record to compare the previous and resulting assignments. These histories and scheduling records are read-only. Use the director workflow for changes.

The [screen walkthrough](../release/UI_UX.md) covers the director workspace, subject import, explicit semester selection, required editable signatories, publication and public print flow.

## Scheduling panel

In `frontend/src/MeetingEditor.jsx` the director chooses the instructor, room, component, weekday, start time and duration in whole minutes. New meetings suggest the available component balance. Shorten or move the interval as needed. The preview shows end time and the projected LEC and LAB balances. The server verifies the proposed interval.

Selecting a saved interval opens the populated form. Save Changes updates that meeting. A rejected edit leaves the saved meeting intact and keeps the draft available for correction. Cancel discards the draft. Delete Meeting asks for confirmation against the saved day and interval. Shared meetings display their details with editing and deletion disabled.

## Weekly availability and conflicts

The Monday–Sunday grid shows the selected class type's hours. White means available, gray indicates the instructor's bookings, amber identifies section or room bookings, and light blue shows the selection. A red outline and written warning identify an overlap. The legend and booking details supplement color. The Day grid reserves lunch from noon to 13:00.

Select a day and time in either order or select one cell. Use the time and duration controls for exact minutes. Hover, focus or tap a block for details. The grid clips bookings at its boundaries and lists full intervals outside the displayed hours below it. The weekday headings and time column stay visible when scrolling.

The editor checks same-semester Draft and Published bookings. Change the instructor or room to refresh the display. View opens a weekly schedule for the conflicting instructor, room or section. Close or Escape returns to the unchanged form. Save is disabled for incomplete forms, pending or unavailable availability data and known conflicts.

## Director review of shared teaching

An eligible exact match opens [Confirm Combined Class](../testing/stage-e/combined-review.png) for a common room or [Instructor Assigned to Multiple Rooms](../testing/stage-e/rotating-review.png) for separate rooms. Both show the instructor, intervals, sections, subjects, room assignments and type. Cancel and Escape preserve the original form. Only the explicit authorization action submits the reviewed change.

The [shared editor](../testing/stage-e/edit-rotation.png) supports section selection, per-participant balance projections and an availability selector. The selected participant determines which section and room are highlighted. Review validates the entire group. Linked bookings retain read-only individual details. Edit Shared Session opens group controls. Delete Shared Session requires confirmation listing the affected sections. Reducing the group to one section prompts for dissolution.

## Public schedule reconciliation

- Public pages are account-free on the authorized LAN.
- Show only Published curriculum and teacher schedules.
- Keep Log in as a management entry point.
- Do not display management controls or drafts.

The shared header identifies CTU Ginatilan. Log in sits at the right, receives keyboard focus first and has a gold focus outline. The page uses Public Sans if installed locally, then the system UI font. The calendar illustration, tab icon and controls use local assets. No internet font request is needed.

Published Schedules shows the first published semester returned by the server, newest first. The Curriculum and Teachers switch replaces the two folders. Search ignores case and surrounding spaces and matches names, program codes and program titles. Changing semester keeps the search. Changing schedule type clears it. Both changes close open details. Selecting the active type again preserves the search and open detail.

The curriculum table shows the name, linked program and Shift badge. Day and Night have distinct colors. Other shifts retain their labels and a missing value reads “Not set”. The teacher table omits Shift. View opens one detail row at a time. Hide closes it. Print / Save PDF opens the selected schedule and semester in a new tab. At 720 pixels and below the rows stack as cards and the search moves below the switch.

### Finding a schedule

| What the visitor sees | Available action |
| --- | --- |
| No published semesters | **Check again** reloads the semester list. The page hides the selector until a published semester exists. |
| A term with no rows of the selected type | Change schedule type or semester. |
| Search returns no matches | **Clear search** restores the list and returns focus to the search box. The desktop table header reports the result count when matches exist. |
| A semester, list or detail request fails | **Try again** retries that request. A list or detail retry keeps the chosen semester and search. |

### Loading and transitions

While semesters load, placeholders reserve space for the selector, toolbar and schedule rows. Switching semester or schedule type replaces only the list with placeholders. Teacher rows omit the shift badge. Opening **View** shows a weekly placeholder inside the selected row. Search filters already loaded rows immediately.

The placeholders are decorative and cannot receive keyboard focus. A separate status message identifies what is loading. The sign-in button displays a spinner beside **Logging in…**. Loaded content appears immediately with a short fade and slight upward movement. When the device requests reduced motion, placeholders stay still, content appears without the transition and the sign-in button uses text alone. No request is held open to finish an animation.

### Weekly details

The highlighted row expands into weekday groups ordered Monday through Sunday. Each group lists meetings by start time with exact start and end minutes and LEC or LAB. On phones the time appears above the subject. Curriculum details use the copied subject code and title from the selected curriculum. For instructor and room names on a section, open **Print / Save PDF**.

Teacher details show the section and room. Each shared interval lists its published section, code and room assignments together. The display uses the server's reported teaching minutes without adding the participant times.

## Campus Director sign-in

**Log in** opens a form with required username and password fields. **Show password** is optional and resets on submission. During submission the button reads **Logging in…** and duplicate submissions are disabled. Failed credentials prompt the Director to check case and spaces. The form retains server feedback about throttling and distinguishes connection failures. **Schedules** clears the credentials and returns to public viewing. The authenticated header retains **Log out**.

## P7 semester selection

Directors choose a school year and semester before creating a curriculum. Visitors see only terms containing published sections and can switch between searchable curriculum and teacher lists. Changing terms closes any open detail. Each row links to a print view scoped to the selected term.
