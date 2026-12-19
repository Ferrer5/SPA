// Shared editor setup for the Stage C and D loopback browser cases.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')

async function run(browser, port, test) {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const button = name => page.getByRole('button', { name, exact: true })
  const field = name => page.getByLabel(name, { exact: true })
  const panel = page.locator('.scheduling-panel')
  const summary = panel.locator('.meeting-summary')
  const saved = name => panel.locator('.meeting-grid button').filter({ hasText: name })
  const mutations = []
  page.on('request', request => {
    if (request.method() !== 'GET' && request.url().includes('/meetings/')) mutations.push(request.method())
  })
  await page.goto('http://127.0.0.1:' + Number(port))
  await button('Log in').click()
  await field('Username').fill('stage-c-director')
  await field('Password').fill(process.env.SPA_BROWSER_PASSWORD)
  await page.locator('.login-shell form button').click()
  await button('Curriculums').click()
  await page.locator('.term-picker select').selectOption({ index: 1 })
  await button(test === '15' ? 'Studio A' : 'Editor A').click()
  await button('Select the Teacher and Schedule').click()
  if (test === '15') return require('./stage_e_browser.cjs')({ page, panel, button, field, saved })
  if (['06', '07', '08'].includes(test)) {
    return require('./stage_d_browser.cjs')({ page, panel, button, field, saved, test, mutations })
  }
  await saved('08:17').click()
  const start = field('Start time')
  const length = field('Duration in minutes')
  const status = text => page.locator('.director-main > p').filter({ hasText: text }).first().waitFor()
  const submit = async expected => {
    const response = page.waitForResponse(r => r.request().method() === 'PATCH')
    await button('Save Changes').click()
    assert.equal((await response).status(), expected)
    if (expected === 400) await panel.getByRole('alert').waitFor()
    else await button('Save Meeting').waitFor()
  }

  if (test === 'minimum') {
    await start.fill('07:40')
    await length.fill('29')
    assert.ok(await button('Save Changes').isDisabled())
    await length.fill('30')
    await summary.getByText('End time 08:10').waitFor()
    await page.waitForSelector('.meeting-actions button[type=submit]:enabled')
    await button('Create Shared Session').click()
    const group = page.locator('.share-editor')
    const input = group.getByLabel('Duration in minutes')
    for (const kind of ['combined', 'rotating']) {
      await group.getByLabel('Shared-session type').selectOption(kind)
      await input.fill('29')
      assert.ok(await button('Review shared schedule').isDisabled())
      await input.fill('30')
      assert.ok(await button('Review shared schedule').isEnabled())
    }
    assert.equal(mutations.length, 0)
    return
  }

  if (test === '09') {
    assert.equal(await field('instructor').locator('option:checked').innerText(), 'Test One')
    assert.equal(await field('room').locator('option:checked').innerText(), 'Room A')
    assert.equal(await field('day').inputValue(), 'Tuesday')
    assert.equal(await field('component').inputValue(), 'LEC')
    assert.equal(await start.inputValue(), '08:17')
    assert.equal(await length.inputValue(), '75')
    assert.match(await summary.innerText(), /09:32/)
    await start.fill('09:03')
    await length.fill('31')
    assert.match(await summary.innerText(), /09:34[\s\S]*LEC 0h 44m/)
    await button('Cancel').click()
    await saved('08:17').click()
    assert.equal(await length.inputValue(), '75')
    assert.equal(await start.inputValue(), '08:17')
    await saved('Shared').click()
    await panel.getByRole('note').waitFor()
    assert.equal(await start.isDisabled(), true)
    assert.equal(await button('Delete Meeting').count(), 0)
    assert.equal(await button('Save Changes').count(), 0)
    assert.deepEqual(mutations, [])
  } else if (test === '10') {
    const original = await saved('08:17').innerText()
    for (const [day, time, n, message] of [
      ['Tuesday', '08:17', '76', /remaining LEC/i],
      ['Tuesday', '11:59', '75', /12:00-13:00/],
      ['Tuesday', '06:59', '75', /within Day/],
    ]) {
      await field('day').selectOption(day)
      await start.fill(time)
      await length.fill(n)
      await submit(400)
      assert.match(await panel.getByRole('alert').innerText(), message)
      assert.equal(await saved('08:17').innerText(), original)
      assert.equal(await start.inputValue(), time)
    }
    // The Stage D preview now blocks this conflict before a PATCH is sent.
    await field('day').selectOption('Friday')
    await start.fill('13:15')
    await panel.locator('.booking-conflict').waitFor()
    assert.equal(await button('Save Changes').isDisabled(), true)
    await field('day').selectOption('Tuesday')
    await start.fill('08:18')
    await submit(200) // Overlaps its old interval and uses the entire LEC balance.
    await status('Published')
    await saved('08:18').click()
    await field('instructor').selectOption({ label: 'Test Two' })
    await field('room').selectOption({ label: 'Room B' })
    await field('day').selectOption('Sunday')
    await start.fill('10:45')
    await length.fill('45')
    await submit(200)
    await status('Draft')
    await saved('16:00').click()
    await field('component').selectOption('LEC')
    await length.fill('30')
    assert.match(await summary.innerText(), /LEC 0h 0m · LAB 3h 0m/)
    await submit(200)
    await saved('13:30').waitFor()
    assert.deepEqual(mutations, Array(6).fill('PATCH'))
  } else if (test === '11') {
    await start.fill('11:00')
    for (const accept of [false, true]) {
      const dialog = page.waitForEvent('dialog')
      const click = button('Delete Meeting').click()
      const prompt = await dialog
      assert.equal(prompt.type(), 'confirm')
      assert.match(prompt.message(), /Tuesday, 08:17–09:32/)
      if (accept) await prompt.accept()
      else await prompt.dismiss()
      await click
      if (!accept) {
        assert.deepEqual(mutations, [])
        assert.equal(await start.inputValue(), '11:00')
      }
    }
    await status('Draft')
    assert.deepEqual(mutations, ['DELETE'])
    assert.equal(await saved('08:17').count(), 0)
    await page.getByText(/LEC 1h 15m\/2 remaining/).waitFor()
  } else throw new Error('Unknown Stage C case')
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    await run(browser, process.argv[2], process.argv[3])
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
