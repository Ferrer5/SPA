// CR-T14 browser evidence on the synthetic loopback Django server.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

async function capture() {
  const base = 'http://127.0.0.1:' + Number(process.argv[2]) + '/admin/'
  const output = path.join(__dirname, '../docs/testing/stage-f')
  fs.mkdirSync(output, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1536, height: 900 }, colorScheme: 'light' })
    page.setDefaultTimeout(12000)
    await page.goto(base)
    await page.locator('#id_username').fill('demo-director')
    await page.locator('#id_password').fill(process.env.SPA_BROWSER_PASSWORD)
    await page.locator('input[type=submit]').click()
    await page.locator('#user-tools').waitFor()
    const pages = [
      ['meeting', 'meetings', 'IT 101'],
      ['sharedteachingsession', 'shared-sessions', 'BIT-1B — Lab 102'],
      ['sharedteachingsessionparticipant', 'participants', 'Rotating Instructor'],
      ['maker', 'makers', 'Alex Rivera'],
      ['sharedsessionauthorization', 'authorization-history', 'Rotating Instructor'],
    ]
    for (const [model, name, label] of pages) {
      await page.goto(base + 'core/' + model + '/')
      const table = page.locator('#result_list')
      assert.ok((await table.innerText()).includes(label), model)
      assert.equal(await page.locator('#content .object-tools .addlink,#result_list .action-select').count(), 0)
      assert.ok(await page.locator('link[href*="admin/css/base.css"]').count())
      await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true })
    }
  } finally { await browser.close() }
}

capture().catch(error => { console.error(error.message); process.exitCode = 1 })
