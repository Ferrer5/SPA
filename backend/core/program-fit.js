// Keep the supplied design unchanged for cells that already fit.
function renderSectionPrint(data) {
  const issues = window.renderProgram(data);
  const failed = [];
  function fits(block) {
    const box = block.getBoundingClientRect();
    const content = [...block.children].map(child => child.getBoundingClientRect());
    return block.scrollWidth <= block.clientWidth &&
      block.scrollHeight <= block.clientHeight &&
      content.every((rect, i) =>
        rect.left >= box.left && rect.right <= box.right &&
        rect.top >= (i ? content[i - 1].bottom : box.top) &&
        rect.bottom <= box.bottom);
  }

  // Use the renderer's chronological order within each weekday.
  const byDay = new Map();
  for (const meeting of data.meetings) {
    if (!byDay.has(meeting.day)) byDay.set(meeting.day, []);
    byDay.get(meeting.day).push(meeting);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.start.localeCompare(b.start));
  for (const block of document.querySelectorAll('.meeting-block')) {
    const day = block.parentElement.previousElementSibling.textContent;
    const meeting = byDay.get(day).shift();
    if (fits(block)) continue;
    // Replace only this cell's original warning, retaining any summary,
    // signatory, missing-room or other errors from the reference renderer.
    const index = issues.indexOf('Text does not fit: ' + block.textContent);
    if (index !== -1) issues.splice(index, 1);
    const original = parseFloat(getComputedStyle(block).fontSize) * 72 / 96;
    block.classList.add('fit');
    for (const size of [8, 7.5, 7, 6.9, 6.75, 6.5]) {
      if (size > original + 0.01) continue;
      block.style.setProperty('--meeting-size', size + 'pt');
      if (fits(block)) break;
    }
    if (!fits(block)) block.style.paddingBlock = '0';
    if (!fits(block)) {
      failed.push(day + ' ' + meeting.start + '–' + meeting.end + ' · ' +
        meeting.code + (data.layoutVersion === 2 ? '' : ' (' + meeting.component + ')') +
        ' · ' + meeting.instructor + ' · ' + meeting.room);
    }
  }
  if (!failed.length && !issues.length) return;

  // An incomplete schedule must not be issued via browser Print or Save PDF.
  const warning = document.createElement('section');
  warning.className = 'print-error';
  const heading = document.createElement('h1');
  heading.textContent = 'Schedule cannot be printed';
  warning.append(heading);
  if (failed.length) {
    const message = document.createElement('p');
    message.textContent = 'The full meeting details do not fit at the 6.5 pt minimum in the one-page timetable. No schedule was printed.';
    warning.append(message);
  }
  const errors = [...failed, ...issues];
  if (errors.length > 1) {
    const count = document.createElement('p');
    count.textContent = errors.length + ' issues. Review the full list on screen before printing.';
    warning.append(count);
  }
  for (const text of errors) {
    const line = document.createElement('p');
    line.className = 'print-issue';
    line.textContent = text;
    warning.append(line);
  }
  document.getElementById('print-sheet').replaceWith(warning);
}
