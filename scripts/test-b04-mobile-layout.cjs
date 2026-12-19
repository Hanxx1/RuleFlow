const assert = require('node:assert/strict')
const {chromium} = require('playwright')

const base = process.env.FORM_DEMO_URL || 'http://127.0.0.1:5174'

;(async () => {
  if (!process.env.CAPTURE_EMAIL || !process.env.CAPTURE_PASSWORD) throw Error('Synthetic account required')
  const browser = await chromium.launch({channel: 'msedge', headless: true})
  try {
    for (const width of [320, 390, 430]) {
      const context = await browser.newContext({viewport: {width, height: 844}})
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(base + '/auth/login')
      await page.getByLabel('邮箱').fill(process.env.CAPTURE_EMAIL)
      await page.locator('#auth-password').fill(process.env.CAPTURE_PASSWORD)
      await page.getByRole('button', {name: '登录', exact: true}).click()
      await page.waitForURL(url => !url.pathname.startsWith('/auth/'))
      await page.getByRole('link', {name: '我的课程', exact: true}).click()
      await page.getByRole('button', {name: '新增课程', exact: true}).click()
      await page.getByLabel('课程名称').fill('合成课程资料核对')
      await page.getByLabel('学期').fill('2026 秋季')
      await page.getByRole('button', {name: '保存课程'}).click()
      await page.getByRole('button', {name: '资料', exact: true}).click()
      const panel = page.locator('.material-reader')
      await panel.getByText('课程资料服务待接入，当前未查询资料。').waitFor()
      assert.equal(await panel.getByRole('button', {name: '检索'}).count(), 0)
      assert.equal(await panel.getByRole('button', {name: '关联到本课'}).count(), 0)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      assert.deepEqual(errors, [])
      await context.close()
    }
    console.log('B04 formal unavailable state and 320/390/430 mobile layout passed')
  } finally { await browser.close() }
})().catch(error => {console.error(error); process.exitCode = 1})
