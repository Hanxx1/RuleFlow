const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const {PDFDocument, StandardFonts} = require('../mobile/node_modules/pdf-lib')

const base = process.env.FORM_DEMO_URL || 'http://127.0.0.1:5174'

async function login(page) {
  await page.goto(base + '/auth/login')
  await page.getByLabel('邮箱').fill(process.env.CAPTURE_EMAIL)
  await page.locator('#auth-password').fill(process.env.CAPTURE_PASSWORD)
  await page.getByRole('button', {name: '登录', exact: true}).click()
  await page.waitForURL(url => !url.pathname.startsWith('/auth/'), {timeout: 10000}).catch(async error => {
    console.error('Login page feedback:', (await page.locator('main').innerText()).slice(0, 600))
    throw error
  })
}

async function openPrivacy(page, id) {
  await page.evaluate(async documentId => {
    const app = document.querySelector('#app').__vue_app__
    await app.config.globalProperties.$router.push(`/documents/${documentId}/privacy`)
  }, id)
}

;(async () => {
  if (!process.env.CAPTURE_EMAIL || !process.env.CAPTURE_PASSWORD) throw Error('Synthetic account required')
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([320, 400])
  page.drawText('Synthetic phone 13800138000', {x: 24, y: 350, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica)})
  const pdfBytes = Buffer.from(await pdf.save())
  const browser = await chromium.launch({channel: 'msedge', headless: true})
  try {
    for (const width of [320, 390, 430]) {
      const context = await browser.newContext({viewport: {width, height: 844}, acceptDownloads: true})
      const browserPage = await context.newPage()
      const errors = []
      browserPage.on('pageerror', error => errors.push(error.message))
      browserPage.on('dialog', dialog => dialog.accept())
      await login(browserPage)
      await browserPage.getByRole('link', {name: '知识库', exact: true}).click()
      await browserPage.getByLabel('资料标题').fill('合成脱敏移动端核对')
      await browserPage.locator('input[type=file]').setInputFiles({name: 'synthetic-privacy.pdf', mimeType: 'application/pdf', buffer: pdfBytes})
      await browserPage.getByRole('checkbox', {name: /我已人工核对资料隐私/}).check()
      const imported = browserPage.waitForResponse(response => response.url().includes('/api/v1/knowledge/documents') && response.request().method() === 'POST')
      await browserPage.getByRole('button', {name: '导入到知识库'}).click()
      const payload = await (await imported).json()
      const id = payload.data?.document_id || payload.document_id
      assert.ok(id, 'real import must return a document ID')

      if (width === 390) {
        await browserPage.route(`**/api/v1/documents/${id}`, route => route.fulfill({status: 503, contentType: 'application/json', body: '{"detail":"synthetic outage"}'}), {times: 1})
      }
      await openPrivacy(browserPage, id)
      if (width === 390) {
        await browserPage.getByRole('heading', {name: '文件暂时无法读取'}).waitFor()
        await browserPage.getByRole('button', {name: '重试读取'}).click()
      }
      await browserPage.getByRole('heading', {name: 'synthetic-privacy.pdf'}).waitFor()
      await browserPage.evaluate(() => window.scrollTo(0, 0))
      const original = browserPage.locator('.privacy-original-details')
      await original.locator('summary').click()
      await original.locator('.evidence-page img').waitFor()
      await original.locator('summary').click()
      assert.equal(await browserPage.getByRole('button', {name: '生成已遮盖副本'}).count(), 0)
      await browserPage.getByRole('button', {name: '扫描敏感内容'}).click()
      const generate = browserPage.getByRole('button', {name: '生成已遮盖副本'})
      await generate.waitFor()
      assert.equal(await browserPage.locator('.privacy-finding').count(), 1)
      assert.equal(await generate.isDisabled(), true)
      await browserPage.locator('.privacy-finding input').check()
      assert.equal(await generate.isDisabled(), true)
      await browserPage.getByRole('checkbox', {name: /我已核对所选区域/}).check()
      assert.equal(await generate.isEnabled(), true)
      await generate.click()
      await browserPage.getByRole('link', {name: '下载脱敏副本'}).waitFor()
      const [download] = await Promise.all([
        browserPage.waitForEvent('download'),
        browserPage.getByRole('link', {name: '下载脱敏副本'}).click(),
      ])
      assert.equal(download.suggestedFilename(), 'privacy-safe.pdf')
      await browserPage.getByRole('button', {name: '重新扫描'}).click()
      await browserPage.locator('.privacy-finding').first().waitFor()
      assert.equal(await browserPage.getByRole('link', {name: '下载脱敏副本'}).count(), 0)
      assert.equal(await browserPage.locator('.privacy-finding input').isChecked(), false)
      assert.equal(await browserPage.evaluate(() => document.documentElement.scrollWidth), width)
      assert.deepEqual(errors, [])
      await context.close()
    }
    console.log('B05 real synthetic import, read retry, scan, consent, copy, rescan and 320/390/430 mobile layout passed')
  } finally { await browser.close() }
})().catch(error => {console.error(error); process.exitCode = 1})
