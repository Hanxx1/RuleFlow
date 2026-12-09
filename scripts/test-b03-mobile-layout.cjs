const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const path = require('node:path')

const base = process.env.FORM_DEMO_URL || 'http://127.0.0.1:5174'

;(async () => {
  if (!process.env.CAPTURE_EMAIL || !process.env.CAPTURE_PASSWORD) throw Error('Synthetic account required')
  const browser = await chromium.launch({channel: 'msedge', headless: true})
  try {
    let createdFixture = false
    for (const width of [320, 390, 430]) {
      const context = await browser.newContext({viewport: {width, height: 844}})
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('dialog', dialog => dialog.accept())
      await page.goto(base + '/auth/login')
      await page.getByLabel('邮箱').fill(process.env.CAPTURE_EMAIL)
      await page.locator('#auth-password').fill(process.env.CAPTURE_PASSWORD)
      await page.getByRole('button', {name: '登录', exact: true}).click()
      await page.waitForURL(url => !url.pathname.startsWith('/auth/'))
      await page.getByRole('link', {name: '材料库', exact: true}).click()
      await page.getByText(/还没有材料|合成测试材料\.txt/).first().waitFor()
      if (await page.getByRole('heading', {name: '还没有材料'}).count()) {
        assert.equal(await page.getByRole('searchbox').count(), 0)
        await page.getByRole('button', {name: '上传第一份材料'}).click()
        await page.locator('.vault-form input[type=file]').setInputFiles({name: '合成测试材料.txt', mimeType: 'text/plain', buffer: Buffer.from('合成材料，仅用于界面测试。')})
        await page.getByRole('checkbox', {name: /我已核对材料隐私/}).check()
        await page.getByRole('button', {name: '上传并保存'}).click()
        createdFixture = true
      }
      await page.getByRole('button', {name: '查看 合成测试材料.txt'}).waitFor()
      if (width === 390 && process.env.CAPTURE_DIR) await page.screenshot({path: path.join(process.env.CAPTURE_DIR, 'B03-vault-list-round2-390.png')})
      await page.getByRole('button', {name: '查看 合成测试材料.txt'}).click()
      await page.getByRole('link', {name: '下载文件'}).waitFor()
      await page.getByRole('button', {name: /关闭合成测试材料/}).click()
      await page.getByRole('searchbox', {name: '搜索材料名称'}).fill('不存在的合成文件')
      await page.getByRole('button', {name: '搜索'}).click()
      await page.getByRole('heading', {name: '未找到符合条件的材料'}).waitFor()
      if (width === 390 && process.env.CAPTURE_DIR) await page.screenshot({path: path.join(process.env.CAPTURE_DIR, 'B03-vault-no-results-round2-390.png')})
      await page.getByRole('button', {name: '清除筛选'}).click()
      await page.getByRole('button', {name: '查看 合成测试材料.txt'}).waitFor()
      await page.locator('.app-header').getByRole('button', {name: '上传材料'}).click()
      assert.equal(await page.getByRole('button', {name: '上传并保存'}).isDisabled(), true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      assert.deepEqual(errors, [])
      if (width === 430 && createdFixture) {
        await page.getByRole('button', {name: /关闭上传材料/}).click()
        await page.getByRole('button', {name: '管理 合成测试材料.txt'}).click()
        await page.getByRole('button', {name: '删除整份材料'}).click()
        await page.getByRole('heading', {name: '还没有材料'}).waitFor()
      }
      await context.close()
    }
    console.log('B03 mobile search, reset, consent gate, and layout passed at 320, 390, 430 CSS px')
  } finally { await browser.close() }
})().catch(error => {console.error(error); process.exitCode = 1})
