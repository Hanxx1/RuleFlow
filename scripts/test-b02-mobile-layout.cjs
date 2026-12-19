const assert = require('node:assert/strict')
const {chromium} = require('playwright')

const base = process.env.FORM_DEMO_URL || 'http://127.0.0.1:5174'

;(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true})
  try {
    for (const width of [320, 390, 430]) {
      const context = await browser.newContext({viewport: {width, height: 844}})
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(base + '/forms/import?from=home')
      await page.locator('.intake-picker input[type=file]').first().waitFor()
      assert.equal(await page.locator('.intake-picker input[type=file]').count(), 2)
      await page.getByRole('button', {name: '核对通知与申请表'}).click()
      assert.match(await page.getByRole('alert').innerText(), /通知正文/)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)

      await page.goto(base + '/demo/forms')
      const picker = page.locator('.scenario-picker')
      assert.equal(await picker.getAttribute('open'), null)
      await picker.locator('summary').click()
      await page.getByRole('button', {name: /学生请假申请/}).click()
      assert.match(await page.getByRole('region', {name: '模板来源'}).innerText(), /学生请假申请/)
      await page.getByRole('button', {name: '用示例资料补齐空项'}).click()
      await page.getByRole('button', {name: '预览填写内容'}).click()
      assert.equal(await page.getByRole('button', {name: /确认并下载/}).isDisabled(), true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      assert.deepEqual(errors, [])
      await context.close()
    }
    console.log('B02 mobile layout and confirmation gates passed at 320, 390, 430 CSS px')
  } finally { await browser.close() }
})().catch(error => {console.error(error); process.exitCode = 1})
