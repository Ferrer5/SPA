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

  for (const block of document.querySelectorAll('.meeting-block')) {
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
    if (!fits(block)) {
      const day = block.parentElement.previousElementSibling.textContent;
      failed.push(day + ': ' + [...block.children].map(el => el.textContent).join(' / '));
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
    message.textContent = 'These meetings cannot fit readably in the approved timetable. Request a layout review.';
    warning.append(message);
  }
  for (const text of [...failed, ...issues]) {
    const line = document.createElement('p');
    line.textContent = text;
    warning.append(line);
  }
  document.getElementById('print-sheet').replaceWith(warning);
}
