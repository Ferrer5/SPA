// A director can approve overlapping instruction without ever combining rooms.
const assert = require('node:assert/strict')

module.exports = async function independentMeetings({ page, button, field }) {
  const editor = page.locator('dialog.plot-dialog')
  const review = editor.locator('.overlap-review')
  const open = button('Review instructor overlap')
  await page.locator('.record-table tbody tr').filter({ hasText:'2026-2027' })
    .getByRole('button', { name:'Open', exact:true }).click()
  await field('Actions for BSIT - 4A').selectOption('plot')
  await button('Schedule class on Monday 8:00 AM').click()
  await open.waitFor()
  await field('room').selectOption({ label:'Room 201' })
  await editor.getByText('Room conflict.', {exact:true}).waitFor()
  assert(await button('Save Meeting').isDisabled())
  assert.equal(await open.count(), 0)
  await field('room').selectOption({ label:'Room 401' })
  await open.click()
  const details = await review.innerText()
  for (const label of ['CC 214', 'IT 412', 'Room 201', 'Room 401', 'BSIT - 2A', 'BSIT - 4A']) {
    assert(details.includes(label))
  }
  await review.getByRole('button', { name:'Cancel' }).click()
  await open.click()
  await button('Authorize overlap and save').click()
  await editor.waitFor({ state:'detached' })
  await button('Edit IT 412 LEC Monday 8:00 AM').click()
  page.once('dialog', dialog => dialog.accept())
  await button('Delete Meeting').click()
  await editor.waitFor({ state:'detached' })
}
