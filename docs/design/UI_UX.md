# SPA interface and interaction design, version 1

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

The shared header identifies CTU Ginatilan. Log in is the first keyboard stop and has a gold focus outline. The page uses Public Sans if installed locally, then the system UI font. No internet font request is needed.

Published Schedules shows the first published semester returned by the server, newest first. The Curriculum and Teachers switch replaces the two folders. Search ignores case and surrounding spaces and matches names and curriculum majors. Changing semester keeps the search. Changing schedule type clears it. Both changes close open details. Selecting the active type again preserves the search and open detail.

The curriculum table shows the name, major and Shift badge. Day and Night have distinct colors. Other shifts retain their labels and a missing value reads “Not set”. The teacher table omits Shift. View opens one detail row at a time. Hide closes it. Print / Save PDF opens the selected schedule and semester in a new tab. At 720 pixels and below the rows stack as cards and the search moves below the switch.

## P7 semester selection

Directors choose a school year and semester before creating a curriculum. Visitors see only terms containing published sections and can switch between searchable curriculum and teacher lists. Changing terms closes any open detail. Each row links to a print view scoped to the selected term.
