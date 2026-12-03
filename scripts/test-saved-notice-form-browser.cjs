// Run against a fresh local development backend with DATABASE_PATH and DOCUMENT_UPLOAD_ROOT
// matching the last two arguments. All accounts and filled values are synthetic.
const assert = require('node:assert/strict')
const {randomUUID} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {mkdir,readFile,writeFile} = require('node:fs/promises')
const path = require('node:path')
const {chromium} = require('playwright')
const {unzipSync,strFromU8} = require('../mobile/node_modules/fflate')
const data = require('../mobile/src/features/formDemo/templateData.json')

const [replacementPath,out,db,documentRoot] = process.argv.slice(2)
const base = process.env.FORM_DEMO_URL || 'http://127.0.0.1:5199'
const backend = process.env.SAVED_FORM_API || 'http://127.0.0.1:8026'
const python = process.env.SAVED_FORM_PYTHON || 'python'
const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const aName = '附件1_奖学金.xlsx'
const bName = '附件2_补办.docx'
const sourceText = limit => [
  '联调用办理通知',
  `附件1申请理由不超过${limit}字。`,
  '附件1文件名为“姓名_学号_奖学金.xlsx”。',
  '附件2申请理由不超过35字。',
  '附件2文件名为“学号_姓名_补办.docx”。',
  '附件1请以打印预览核对申请理由是否完整。',
  '申请人签字后交件。',
].join('\n')

async function call(url,{token,status=200,method='GET',body}={}) {
  const json = body && !(body instanceof FormData)
  const response = await fetch(backend+url,{method,headers:{
    ...(token ? {Authorization:'Bearer '+token} : {}),
    ...(json ? {'Content-Type':'application/json'} : {}),
  },body:json ? JSON.stringify(body) : body})
  assert.equal(response.status,status,`${method} ${url}`)
  return (await response.json()).data
}

async function account() {
  const email = 'rf028-'+randomUUID().slice(0,12)+'@example.com'
  const password = randomUUID()
  const registered = await call('/api/v1/auth/register',{method:'POST',body:{email,password}})
  await call('/api/v1/auth/verify',{method:'POST',body:{token:registered.development_verification_token}})
  const signedIn = await call('/api/v1/auth/login',{method:'POST',body:{email,password}})
  return {email,password,token:signedIn.access_token,id:signedIn.user.id}
}

async function run() {
  assert.ok(replacementPath && out && db && documentRoot,'需要原件、证据目录、隔离数据库及原件目录')
  assert.equal(new URL(base).hostname,'127.0.0.1')
  assert.equal(new URL(backend).hostname,'127.0.0.1')
  await mkdir(out,{recursive:true})
  const scholarship = Buffer.from(data['scholarship.xlsx'],'base64')
  const replacement = await readFile(replacementPath)
  const {id:owner,email,password,token} = await account()
  const other = await account()
  const {id:batch} = await call('/api/v1/import-batches',{token,method:'POST',body:{title:'双表联调'}})
  const batchPath = '/api/v1/import-batches/'+batch
  const upload = async (name,mime,raw) => {
    const body = new FormData()
    body.append('consent','true')
    body.append('files',new File([raw],name,{type:mime}))
    const [source] = await call(batchPath+'/sources/files',{token,method:'POST',body})
    return source
  }
  const remove = source => call(batchPath+'/sources/'+source.id,{token,method:'DELETE'})
  let notice = await upload('办理通知.txt','text/plain',sourceText(180))
  let a = await upload(aName,xlsxMime,scholarship)
  const b = await upload(bName,docxMime,replacement)
  const batchRecord = await call(batchPath,{token})
  await call(batchPath+'/form-context?expected_revision='+batchRecord.revision,{token:other.token,status:404})
  await call(batchPath+'/form-context?expected_revision='+batchRecord.revision,{status:401})

  const browser = await chromium.launch({channel:'msedge',headless:true})
  try {
    const context = await browser.newContext({viewport:{width:480,height:930},acceptDownloads:true})
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    const writes = []
    const downloads = []
    page.on('pageerror',error=>errors.push(error.message))
    page.on('download',download=>downloads.push(download.suggestedFilename()))
    await page.goto(base+'/auth/login')
    await page.locator('input[type=email]').fill(email)
    await page.locator('input[type=password]').fill(password)
    await page.getByRole('button',{name:'提交',exact:true}).click()
    await page.waitForURL(url=>!url.pathname.startsWith('/auth'))
    page.on('request',request=>{
      if (/\/api\//.test(request.url()) && !request.url().includes('/auth/') &&
          !['GET','OPTIONS'].includes(request.method())) writes.push(request.method())
    })
    // Navigate within the SPA after a normal sign-in (access tokens are in memory).
    const navigate = location => page.locator('#app').evaluate((root,target)=>
      root.__vue_app__.config.globalProperties.$router.push(target),location)
    await navigate('/profile')
    const profile = page.locator('form').filter({has:page.getByRole('heading',{name:'通用资料'})})
    await profile.getByLabel('学校',{exact:true}).fill('南京审计大学')
    await profile.getByLabel('学院',{exact:true}).fill('工学部')
    await profile.getByLabel('专业',{exact:true}).fill('数据科学')
    await profile.getByLabel('班级',{exact:true}).fill('软件一班')
    await profile.getByLabel('身份',{exact:true}).selectOption('undergraduate')
    await profile.getByRole('button',{name:'保存画像',exact:true}).click()
    await page.getByText('个人画像已保存在本机，匹配将读取这份资料。',{exact:true}).waitFor()
    const archive = page.getByRole('region',{name:'本机经历档案'})
    const awardTitle = '校园数据应用评比优胜奖'
    const awardIssuer = '校学生创新实践中心'
    const pendingTitle = '实践成果展示优秀奖'
    const awardForm = archive.locator('form')
    const savePending = awardForm.getByRole('button',{name:'保存为待确认',exact:true})
    const saveConfirmed = awardForm.getByRole('button',{name:'确认并保存经历',exact:true})
    const archived = title=>archive.locator('li').filter({has:page.getByText(title,{exact:true})})
    const enterAward = async (title,month,issuer)=>{
      await awardForm.getByLabel('经历名称').fill(title)
      await awardForm.getByLabel('获奖年月').fill(month)
      await awardForm.getByLabel('颁奖单位').fill(issuer)
    }
    await enterAward(awardTitle,'2026-04','')
    await saveConfirmed.click()
    await archive.getByRole('alert').getByText(/请填写颁奖单位/).waitFor()
    await savePending.click()
    await archived(awardTitle).filter({hasText:'待确认'}).waitFor()
    await archived(awardTitle).getByRole('button',{name:'编辑与核对'}).click()
    await awardForm.getByLabel('颁奖单位').fill(awardIssuer)
    await saveConfirmed.click()
    await archived(awardTitle).getByText('查看用户确认的来源').waitFor()
    await enterAward(pendingTitle,'2026-07',awardIssuer)
    await savePending.click()
    await archived(pendingTitle).filter({hasText:'待确认'}).waitFor()
    await archive.screenshot({path:path.join(out,'本机经历档案.png')})
    console.log('PASS experience editor saves pending rows, requires issuer for confirmation, and lists confirmed sources')
    await navigate('/imports/'+batch+'/sources')
    await page.getByRole('link',{name:'按已保存通知填表'}).click()
    const intake = page.getByRole('region',{name:'已保存通知与附件'})
    const edit = page.getByRole('region',{name:'填写表单'})
    const form = page.getByRole('region',{name:'模板来源'})
    const preview = page.getByRole('region',{name:'导出预览'})
    const radio = source => intake.getByRole('radio',{name:new RegExp(source.replace('.', '\\.'))})
    const refresh = async()=>{
      const response = page.waitForResponse(response=>response.url().includes('/form-context?') && response.ok())
      await intake.getByRole('button',{name:'重新读取来源'}).click()
      await response
      await intake.getByRole('button',{name:'重新读取来源'}).waitFor()
    }
    const pick = async name => radio(name).check()
    const open = async (name,options={})=>{
      await pick(name)
      if (options.notice) await intake.getByRole('combobox',{name:/适用通知/}).selectOption(options.notice)
      if (options.bind) {
        for (const label of ['申请理由','文件名']) {
          await intake.getByRole('combobox',{name:new RegExp('附件1'+label)}).selectOption(options.bind)
        }
      }
      if (!options.draft) await intake.getByLabel('我已核对这份表的通知原文及提交要求').check()
      await intake.getByRole('button',{name:'核验并填写选中原表'}).click()
      await form.getByText('已选原件：'+name+'。',{exact:true}).waitFor()
    }
    const examples = await page.evaluate(async()=>{
      const {exampleValues} = await import('/src/features/formDemo/scenarios.ts')
      return {scholarship:exampleValues.scholarship,photo:exampleValues.photo}
    })
    const allFields = async()=>{
      const button = edit.getByRole('button',{name:'显示并编辑整张表单'})
      if (await button.count()) await button.click()
    }
    const fill = async values=>{
      await allFields()
      for (const [id,value] of Object.entries(values)) {
        const field = edit.locator('#'+id)
        if (!await field.count()) continue
        if (await field.evaluate(element=>element.tagName)==='SELECT') await field.selectOption(value)
        else await field.fill(value)
      }
    }
    const confirm = async()=>{
      if (!await preview.count()) await edit.getByRole('button',{name:'预览填写内容',exact:true}).click()
      await preview.getByLabel('我确认这份文件的填写值和文件名').check()
    }
    const reopen = async credentials=>{
      await page.reload()
      await page.getByRole('link',{name:'登录后继续填表'}).click()
      await page.locator('input[type=email]').fill(credentials.email)
      await page.locator('input[type=password]').fill(credentials.password)
      await page.getByRole('button',{name:'提交',exact:true}).click()
      await page.waitForURL(url=>url.pathname===`/imports/${batch}/forms`)
    }
    const download = async (expected,entry,values,artifactName=expected)=>{
      await confirm()
      const delivery = preview.getByRole('region',{name:'版式与交付检查'})
      await delivery.getByText(expected,{exact:true}).waitFor()
      await delivery.getByText('下载后请按通知自行提交文件。',{exact:true}).waitFor()
      const waiting = page.waitForEvent('download')
      await preview.getByRole('button',{name:/确认并下载/}).click()
      const result = await waiting
      assert.equal(result.suggestedFilename(),expected)
      const output = path.join(out,artifactName)
      await result.saveAs(output)
      const bytes = await readFile(output)
      const parts = unzipSync(new Uint8Array(bytes))
      const text = strFromU8(parts[entry]).replace(/<[^>]+>/g,'')
      for (const value of values) assert.ok(text.includes(value),`${expected} 缺少 ${value}`)
      return {parts,text,bytes}
    }
    const blocked = async (message,afterConfirm)=>{
      const before = downloads.length
      await confirm()
      await afterConfirm?.()
      await preview.getByRole('button',{name:/确认并下载/}).click()
      await page.getByRole('alert').filter({hasText:message}).waitFor()
      assert.equal(downloads.length,before)
      assert.equal(await preview.getByLabel('我确认这份文件的填写值和文件名').isChecked(),false)
    }

    // Update the actual notice while the selected original is in transit.
    await pick(aName)
    await intake.getByLabel('我已核对这份表的通知原文及提交要求').check()
    const firstOriginal = '**/documents/'+a.metadata.document_id+'/content'
    let replacedDuringDownload = false
    await page.route(firstOriginal,async route=>{
      const response = await route.fetch()
      await remove(notice)
      notice = await upload('办理通知.txt','text/plain',sourceText(180))
      replacedDuringDownload = true
      await route.fulfill({response})
    },{times:1})
    await intake.getByRole('button',{name:'核验并填写选中原表'}).click()
    await intake.getByRole('alert').filter({hasText:/来源仍在更新|通知或适用范围已变化/}).waitFor()
    assert.equal(replacedDuringDownload,true)
    assert.equal(await edit.count(),0)
    await refresh()
    console.log('PASS replacing the notice during original delivery suspends the stale form before editing')

    await open(aName)
    await intake.getByText(/原文第 .* 行/).first().waitFor()
    const profileFill = edit.getByRole('region',{name:'账户画像补录'})
    await allFields()
    await edit.locator('#major').fill('手填专业')
    const college = name => profileFill.getByRole('checkbox',{name:new RegExp(name)})
    await profileFill.getByRole('button',{name:'核对可带入的画像字段'}).click()
    await college('院系 · 工学部').waitFor()
    assert.equal(await college('专业').count(),0)
    const applyProfile = profileFill.getByRole('button',{name:'带入选中的空项'})
    const reviseCollege = value => page.evaluate(async ([ownerId,collegeValue])=>{
      const {loadWorkspace,saveWorkspace,formAssertions} = await import('/src/services/clientWorkspace.ts')
      const current = await loadWorkspace(ownerId)
      current.assertions = current.assertions.filter(item=>item.field!=='college')
      current.assertions.push(...formAssertions({college:collegeValue}))
      await saveWorkspace(current)
    },[owner,value])
    await reviseCollege('统计与数据学院')
    await applyProfile.click()
    await profileFill.getByRole('alert').filter({hasText:'画像已更新'}).waitFor()
    assert.equal(await edit.locator('#college').inputValue(),'')
    await college('院系 · 统计与数据学院').waitFor()
    await college('班级 · 软件一班').uncheck()
    await applyProfile.click()
    await page.getByText(/已从当前账户的本机画像带入/).waitFor()
    assert.equal(await edit.locator('#college').inputValue(),'统计与数据学院')
    assert.equal(await edit.locator('#major').inputValue(),'手填专业')
    assert.equal(await edit.locator('#className').inputValue(),'')
    assert.equal(await edit.locator('#studentType').inputValue(),'本科')
    assert.equal(await edit.locator('#name').inputValue(),'')
    assert.equal(await edit.locator('#identity').inputValue(),'')
    await edit.locator('#college').locator('..').getByText('已从个人画像带入',{exact:true}).waitFor()
    console.log('PASS confirmed account profile, school check, stale review, choosing suggestions and manual value protection')
    await fill({...examples.scholarship,name:'顾景禾',studentId:'00003180',college:'统计与数据学院',major:'手填专业'})
    const storedDraftState = () => page.evaluate(ownerId=>new Promise((resolve,reject)=>{
      const request = indexedDB.open('campusweave-form-drafts',1)
      request.onerror = ()=>reject(request.error)
      request.onsuccess = ()=>{
        const db = request.result
        const transaction = db.transaction('accounts')
        const read = transaction.objectStore('accounts').get(ownerId)
        transaction.oncomplete = ()=>{db.close();resolve(read.result)}
        transaction.onabort = ()=>{db.close();reject(transaction.error)}
      }
    }),owner)
    const storedDrafts = async () => (await storedDraftState())?.records ?? []
    const aDraft = page.getByRole('region',{name:'原件草稿'})
    await aDraft.getByRole('button',{name:'保存当前草稿'}).click()
    await aDraft.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    const [savedFromA] = await storedDrafts()
    assert.equal(savedFromA.values.major,'手填专业')
    assert.equal('college' in savedFromA.values,false)
    page.once('dialog',dialog=>dialog.accept())
    await aDraft.getByRole('button',{name:'清除本批次保存的草稿'}).click()
    await reviseCollege('已更正学院')
    await blocked('已从画像带入的字段需要重新核对')
    await edit.getByRole('button',{name:'清除画像带入值'}).click()
    assert.equal(await edit.locator('#college').inputValue(),'')
    assert.equal(await edit.locator('#major').inputValue(),'手填专业')
    console.log('PASS export rejects updated profile; derived values are re-read across drafts; clearing preserves manual data')
    await profileFill.getByRole('button',{name:'核对可带入的画像字段'}).click()
    await college('院系 · 已更正学院').waitFor()
    await applyProfile.click()
    await edit.locator('#college').locator('..').getByText('已从个人画像带入',{exact:true}).waitFor()
    await fill({...examples.scholarship,name:'顾景禾',studentId:'00003180',
      college:'已更正学院',major:'手填专业',className:'软件一班',
      awardDate2:'',awardName2:'',awardIssuer2:''})
    const awardFill = edit.getByRole('region',{name:'从本机经历带入奖项'})
    const reviewAwards = awardFill.getByRole('button',{name:'核对可带入的奖项'})
    const applyAward = awardFill.getByRole('button',{name:'带入奖项 '+awardTitle})
    const reviseAward = issuer=>page.evaluate(async ([ownerId,title,value])=>{
      const {loadExperiences,changeExperience} = await import('/src/features/experience/archive.ts')
      const entry = (await loadExperiences(ownerId)).find(item=>item.title===title)
      await changeExperience(ownerId,{id:entry.id,revision:entry.revision,
        input:{...entry,issuer:value},confirmed:true},()=>true)
    },[owner,awardTitle,issuer])
    await reviewAwards.click()
    await applyAward.waitFor()
    assert.equal(await awardFill.getByText(pendingTitle,{exact:true}).count(),0)
    await reviseAward('校创新实践中心')
    await applyAward.click()
    await awardFill.getByRole('alert').getByText(/重新核对/).waitFor()
    assert.equal(await edit.locator('#awardName2').inputValue(),'')
    await applyAward.click()
    await edit.locator('#awardName2').locator('..').getByText('已从本机经历带入',{exact:true}).waitFor()
    assert.equal(await edit.locator('#awardName1').inputValue(),examples.scholarship.awardName1)
    assert.equal(await edit.locator('#awardIssuer2').inputValue(),'校创新实践中心')
    await reviseAward(awardIssuer)
    await blocked('已带入奖项需要重新核对')
    assert.equal(await edit.locator('#awardName2').inputValue(),awardTitle)
    await edit.locator('#awardName2').fill('手工修正的奖项')
    await edit.getByRole('button',{name:'清除奖项带入值'}).click()
    assert.equal(await edit.locator('#awardName2').inputValue(),'手工修正的奖项')
    assert.equal(await edit.locator('#awardIssuer2').inputValue(),'')
    await edit.locator('#awardName2').fill('')
    await reviewAwards.click()
    await awardFill.locator('li').filter({hasText:'2026-04 · '+awardIssuer}).waitFor()
    await awardFill.getByText('查看用户确认的来源',{exact:true}).click()
    await awardFill.screenshot({path:path.join(out,'核对获奖来源.png')})
    await applyAward.click()
    await edit.locator('#awardIssuer2').locator('..').getByText('已从本机经历带入',{exact:true}).waitFor()
    await aDraft.getByRole('button',{name:'保存当前草稿'}).click()
    await aDraft.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    assert.equal(JSON.stringify(await storedDrafts()).includes(awardTitle),false)
    page.once('dialog',dialog=>dialog.accept())
    await aDraft.getByRole('button',{name:'清除本批次保存的草稿'}).click()
    await open(bName)
    await fill({...examples.photo,name:'周映宁',studentId:'00004291',reason:'原学生证遗失，申请补办。'})
    const reasonPanel = edit.locator('details.reason-draft')
    const draftReason = reasonPanel.getByRole('button',{name:'在本机起草'})
    const reasonPreview = reasonPanel.getByRole('region',{name:'理由草稿预览'})
    const replaceReason = reasonPreview.getByRole('button',{name:'用此稿替换当前理由'})
    const reasonText = () => reasonPreview.locator('.draft-text').innerText()
    const editReason = edit.locator('#reason')
    await reasonPanel.getByText('起草申请补发理由',{exact:true}).click()
    await draftReason.click()
    await reasonPanel.getByRole('alert').filter({hasText:'真实事由'}).waitFor()
    assert.equal(await editReason.inputValue(),'原学生证遗失，申请补办。')
    await reasonPanel.getByLabel('本次真实事由').fill('核对后发现原学生证遗失')
    await draftReason.click()
    assert.ok([...(await reasonText())].length<=35)
    await replaceReason.click()
    const docxReason = '核对后发现原学生证遗失。现申请补发学生证。'
    assert.equal(await editReason.inputValue(),docxReason)
    console.log('PASS DOCX draft requires user-supplied cause, honors the notice limit, and writes only on acceptance')
    await open(aName)
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'顾景禾')
    await reasonPanel.getByText('起草申请理由',{exact:true}).click()
    const initialReason = await editReason.inputValue()
    await draftReason.click()
    assert.equal(await editReason.inputValue(),initialReason)
    assert.ok(!(await reasonText()).includes(awardTitle))
    await editReason.fill('用户刚刚手工改过的理由')
    await reasonPreview.getByRole('status').filter({hasText:'原填写值或所选奖项已变化'}).waitFor()
    assert.equal(await replaceReason.isDisabled(),true)
    await reasonPreview.getByRole('button',{name:'舍弃生成稿'}).click()
    assert.equal(await editReason.inputValue(),'用户刚刚手工改过的理由')
    const cite = reasonPanel.getByRole('checkbox',{name:'引用奖项 '+awardTitle})
    await cite.check()
    await draftReason.click()
    assert.ok((await reasonText()).includes(awardTitle))
    assert.ok(!(await reasonText()).includes(pendingTitle))
    await reasonPreview.getByText(/block:client:/).waitFor()
    await replaceReason.click()
    const used = await editReason.inputValue()
    assert.ok(used.includes(awardTitle))
    await reviseAward('已更新颁奖单位')
    await blocked('申请理由引用的奖项已变化')
    assert.equal(await editReason.inputValue(),used)
    await editReason.fill('我将根据本次申请材料手工核对理由。')
    await edit.getByRole('button',{name:'确认手写理由的事实并解除档案引用'}).click()
    assert.equal(await editReason.inputValue(),'我将根据本次申请材料手工核对理由。')
    await reviseAward(awardIssuer)
    await edit.getByRole('button',{name:'清除奖项带入值'}).click()
    await reviewAwards.click()
    await applyAward.click()
    await edit.locator('#awardIssuer2').locator('..').getByText('已从本机经历带入',{exact:true}).waitFor()
    await cite.check()
    await draftReason.click()
    await reasonPreview.screenshot({path:path.join(out,'申请理由草稿与依据.png')})
    await replaceReason.click()
    const generatedReason = await editReason.inputValue()
    const finalReason = generatedReason+'感谢审核。'
    await editReason.fill(finalReason)
    await edit.getByText('查看修改前的本机稿',{exact:true}).waitFor()
    await open(bName)
    await allFields()
    assert.equal(await editReason.inputValue(),docxReason)
    await open(aName)
    await allFields()
    assert.equal(await editReason.inputValue(),finalReason)
    await edit.getByText('查看修改前的本机稿',{exact:true}).waitFor()
    await confirm()
    await editReason.fill(finalReason+'。')
    assert.equal(await preview.getByLabel('我确认这份文件的填写值和文件名').isChecked(),false)
    assert.equal(await preview.getByRole('button',{name:/确认并下载/}).isDisabled(),true)
    await editReason.fill(finalReason)
    const aFile = await download('顾景禾_00003180_奖学金.xlsx','xl/worksheets/sheet1.xml',
      ['顾景禾','00003180','已更正学院','手填专业',awardTitle,awardIssuer,finalReason])
    assert.ok(aFile.parts['xl/worksheets/sheet2.xml'])
    assert.equal(aFile.text.includes(pendingTitle),false)
    const deliveryReview = preview.getByRole('region',{name:'版式与交付检查'})
    await deliveryReview.getByText(/固定行高可能裁切/).waitFor()
    await deliveryReview.getByText('核对通知中的办理要求',{exact:true}).click()
    await deliveryReview.getByText(/正文第 .* 行 · 附件1请以打印预览核对/).waitFor()
    await deliveryReview.getByText(/正文第 .* 行 · 申请人签字后交件/).waitFor()
    await preview.getByRole('status').filter({hasText:'文件校验通过 · 顾景禾_00003180_奖学金.xlsx'}).waitFor()
    await deliveryReview.screenshot({path:path.join(out,'打印版式与交付检查.png')})
    await page.evaluate(()=>{
      const click = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function() {
        if (!this.download) return click.call(this)
        HTMLAnchorElement.prototype.click = click
        throw Error('本机下载暂时不可用')
      }
    })
    await preview.getByRole('button',{name:/确认并下载/}).click()
    await page.getByRole('alert').filter({hasText:'本机下载暂时不可用'}).waitFor()
    assert.equal(await preview.getByLabel('我确认这份文件的填写值和文件名').isChecked(),true)
    const repeated = await download('顾景禾_00003180_奖学金.xlsx','xl/worksheets/sheet1.xml',[finalReason])
    assert.deepEqual(repeated.bytes,aFile.bytes)
    const scholarshipPath = path.resolve(documentRoot,owner,a.metadata.document_id)
    const scholarshipBytes = await readFile(scholarshipPath)
    try {
      const updated = Buffer.from(scholarshipBytes)
      updated[updated.length-1]^=1
      await writeFile(scholarshipPath,updated)
      await blocked('下载内容与来源原件不一致')
    } finally {
      await writeFile(scholarshipPath,scholarshipBytes)
    }
    assert.equal(await preview.getByText(/文件校验通过/).count(),0)
    assert.equal(await editReason.inputValue(),finalReason)
    console.log('PASS download handoff, original notice steps and file checks; retry uses identical bytes but still rejects a changed original')
    console.log('PASS confirmed award fits empty row; edited source cancels apply/export, manual values survive, actual XLSX matches')
    console.log('PASS scholarship draft keeps manual version, requires explicit source selection, and XLSX contains the exact final reason')
    console.log('PASS saved entry, two named targets, formal lines, drafts and XLSX download')
    assert.equal(await aDraft.getByRole('checkbox',{name:/同时保存/}).count(),0)
    await aDraft.getByRole('button',{name:'保存当前草稿'}).click()
    await aDraft.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    const [savedScholarship] = await storedDrafts()
    assert.equal(JSON.stringify(savedScholarship).includes(finalReason),false)
    assert.equal(JSON.stringify(savedScholarship).includes(awardTitle),false)
    for (const key of ['identity','phone','photo','confirm','filename','reason']) assert.equal(key in savedScholarship.values,false)
    assert.equal('confirmation' in savedScholarship,false)
    await reopen({email,password})
    await open(aName)
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'顾景禾')
    assert.equal(await editReason.inputValue(),'')
    await edit.getByRole('button',{name:'预览填写内容',exact:true}).click()
    assert.equal(await preview.getByLabel('我确认这份文件的填写值和文件名').isChecked(),false)
    await fill({...examples.scholarship,name:'顾景禾',studentId:'00003180',reason:finalReason})
    await edit.locator('#college').fill('')
    await profileFill.getByRole('button',{name:'核对可带入的画像字段'}).click()
    await college('院系 · 已更正学院').waitFor()
    await applyProfile.click()
    await edit.locator('#college').locator('..').getByText('已从个人画像带入',{exact:true}).waitFor()
    await aDraft.screenshot({path:path.join(out,'原件草稿恢复.png')})
    console.log('PASS same-device resume preserves approved edits but omits reason, evidence and export consent')

    const unchangedFile = b.metadata.document_id
    const stored = path.resolve(documentRoot,owner,unchangedFile)
    assert.match(owner,/^[a-z0-9-]+$/)
    assert.match(unchangedFile,/^[a-z0-9-]+$/)
    const original = await readFile(stored)
    assert.deepEqual(original,replacement)
    await open(bName)
    await fill({...examples.photo,name:'周映宁',studentId:'00004291',reason:docxReason})
    try {
      const edited = Buffer.from(original)
      edited[edited.length-1]^=1
      await writeFile(stored,edited)
      await blocked('下载内容与来源原件不一致')
    } finally { await writeFile(stored,original) }
    assert.equal(await edit.locator('#name').inputValue(),'周映宁')
    console.log('PASS same-size on-disk byte change rejected at export, input preserved')

    await pick(aName)
    await intake.getByText('移除或补充本批次原件',{exact:true}).click()
    page.once('dialog',dialog=>dialog.accept())
    await intake.getByRole('button',{name:'移除所选附件'}).click()
    await radio(aName).waitFor({state:'detached'})
    await open(bName)
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'周映宁')
    await intake.getByLabel('选择补充原件').setInputFiles({name:aName,mimeType:xlsxMime,buffer:scholarship})
    const submit = intake.getByRole('button',{name:'上传补充原件'})
    assert.equal(await submit.isDisabled(),true)
    await intake.getByLabel('我已核对该文件的隐私并同意上传到当前账户').check()
    page.once('dialog',dialog=>dialog.accept())
    await submit.click()
    await radio(aName).waitFor()
    const afterReplace = await call(batchPath,{token})
    const replacementSource = afterReplace.sources.find(source=>source.name===aName)
    assert.notEqual(replacementSource.id,a.id)
    a = replacementSource
    await open(bName)
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'周映宁')
    const bFile = await download('00004291_周映宁_补办.docx','word/document.xml',['周映宁','00004291','辅导员','照片',docxReason])
    assert.ok(Object.keys(bFile.parts).every(name=>!name.startsWith('word/media/')))
    await open(aName,{bind:a.id})
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'')
    await page.getByText('对照已移除或改版的草稿',{exact:true}).click()
    await page.getByRole('combobox',{name:/旧草稿/}).selectOption({index:1})
    assert.equal(await editReason.inputValue(),'')
    await page.getByText('查看旧理由（仅供对照）',{exact:true}).click()
    await page.getByText(finalReason,{exact:true}).waitFor()
    assert.equal(await page.getByRole('checkbox',{name:/申请理由 ·/}).count(),0)
    await page.getByText(/院系 · 已更正学院（旧画像值，仅供对照/).waitFor()
    assert.equal(await page.getByRole('checkbox',{name:/院系 · 已更正学院/}).count(),0)
    assert.equal(await edit.locator('#college').inputValue(),'')
    await page.getByRole('checkbox',{name:/姓名 · 顾景禾/}).check()
    await page.getByRole('button',{name:'带入选中的旧值'}).click()
    assert.equal(await edit.locator('#name').inputValue(),'顾景禾')
    assert.equal(await edit.locator('#studentId').inputValue(),'')
    await reviseCollege('换版后核对学院')
    await aDraft.getByRole('button',{name:'保存当前草稿'}).click()
    await aDraft.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    const newDraft = (await storedDrafts()).find(item=>JSON.parse(item.key)[1]===replacementSource.id)
    assert.ok(newDraft)
    assert.deepEqual(newDraft.values,{name:'顾景禾'})
    console.log('PASS IndexedDB replacement draft contains only selected manual values and excludes old profile values')
    const {college:_,...scholarshipFields} = examples.scholarship
    await fill({...scholarshipFields,name:'顾景禾',studentId:'00003180'})
    assert.equal(await edit.locator('#college').inputValue(),'')
    await profileFill.getByRole('button',{name:'核对可带入的画像字段'}).click()
    await college('院系 · 换版后核对学院').waitFor()
    await applyProfile.click()
    await edit.locator('#college').locator('..').getByText('已从个人画像带入',{exact:true}).waitFor()
    await reviseCollege('再次核对学院')
    await blocked('已从画像带入的字段需要重新核对')
    await edit.getByRole('button',{name:'清除画像带入值'}).click()
    await profileFill.getByRole('button',{name:'核对可带入的画像字段'}).click()
    await college('院系 · 再次核对学院').waitFor()
    await applyProfile.click()
    const replacedFile = await download('顾景禾_00003180_奖学金.xlsx','xl/worksheets/sheet1.xml',['再次核对学院'],'换版后奖学金.xlsx')
    assert.equal(replacedFile.text.includes('已更正学院'),false)
    page.once('dialog',dialog=>dialog.accept())
    await aDraft.getByRole('button',{name:'清除本批次保存的草稿'}).click()
    console.log('PASS replaced original exposes old profile as comparison only, excludes it from saved draft, and rechecks current profile before export')

    await remove(notice)
    notice = await upload('更新通知.txt','text/plain',sourceText(170))
    await blocked('通知正文')
    assert.equal(await edit.locator('#name').inputValue(),'顾景禾')
    await refresh()
    await open(aName)
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'顾景禾')
    console.log('PASS changed notice invalidates confirmation and preserves input')

    // Seed one formal same-owner/batch parent link in the isolated fixture. Deletion is via the real API.
    execFileSync(python,['-c',[
      'import json, sqlite3, sys',
      'db, owner, batch, child, parent = sys.argv[1:]',
      'with sqlite3.connect(db) as c:',
      '    assert c.execute("select count(*) from import_sources where owner_id=? and batch_id=? and id in (?,?)",(owner,batch,child,parent)).fetchone()==(2,)',
      '    row = c.execute("select metadata_json from import_sources where id=?",(child,)).fetchone()',
      '    meta = json.loads(row[0]); meta["parent_source_id"] = parent',
      '    c.execute("update import_sources set metadata_json=? where id=? and owner_id=? and batch_id=?",(json.dumps(meta),child,owner,batch))',
    ].join('\n'),db,owner,batch,b.id,notice.id])
    await refresh()
    await open(bName)
    await remove(notice)
    await blocked('父来源待核对')
    await refresh()
    await open(bName,{draft:true})
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'周映宁')
    await edit.getByRole('button',{name:'预览填写内容',exact:true}).click()
    assert.equal(await preview.getByRole('button',{name:/确认并下载/}).isDisabled(),true)
    await page.screenshot({path:path.join(out,'父来源待核对.png'),fullPage:true})
    const alternate = await upload('补充办理说明.txt','text/plain',
      '补充办理说明\n附件2文件名为“学号_姓名_补办.docx”。\n附件2申请理由不超过35字。\n申请人签字后交件。')
    await refresh()
    await open(bName,{notice:alternate.id})
    await download('00004291_周映宁_补办.docx','word/document.xml',['周映宁','原学生证遗失'])
    assert.deepEqual(errors,[])
    assert.deepEqual(writes,['DELETE','POST'])
    console.log('PASS lost parent permits draft only, explicitly confirmed alternate restores export, only explicit replacement wrote data')

    const draftPanel = page.getByRole('region',{name:'原件草稿'})
    assert.deepEqual(await storedDrafts(),[])
    await fill({...examples.photo,name:'沈念秋',studentId:'00004796',phone:'10000004796',
      reason:'遗失旧证，准备补办。'})
    await draftPanel.getByRole('button',{name:'保存当前草稿'}).click()
    await draftPanel.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    await page.evaluate(async ([ownerId,batchId])=>{
      const {openDraftSession,readFormDrafts,saveFormDraft} = await import('/src/features/formDemo/savedFormDrafts.ts')
      const session = {owner:ownerId,epoch:await openDraftSession(ownerId)}
      const [stored] = await readFormDrafts(session,batchId)
      await saveFormDraft(session,batchId,stored.key,stored.scenarioId,{...stored.values,name:'较新的姓名'},stored.revision)
    },[owner,batch])
    await open(bName,{notice:alternate.id})
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'沈念秋')
    await draftPanel.getByRole('button',{name:'保存当前草稿'}).click()
    await draftPanel.getByRole('alert').filter({hasText:'草稿已被其他页面更新'}).waitFor()
    assert.equal(await edit.locator('#name').inputValue(),'沈念秋')
    page.once('dialog',dialog=>dialog.accept())
    await draftPanel.getByRole('button',{name:'读取已保存的版本'}).click()
    await draftPanel.getByText('已读取保存的版本，请重新核对。',{exact:true}).waitFor()
    assert.equal(await edit.locator('#name').inputValue(),'较新的姓名')
    assert.equal(await edit.locator('#phone').inputValue(),'10000004796')
    assert.equal(await editReason.inputValue(),'遗失旧证，准备补办。')
    await fill({name:'沈念秋',reason:'遗失旧证，准备补办。'})
    await draftPanel.getByRole('button',{name:'保存当前草稿'}).click()
    await draftPanel.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    const [saved] = await storedDrafts()
    const record = JSON.stringify(saved)
    assert.equal(saved.values.name,'沈念秋')
    assert.equal(saved.values.studentId,'00004796')
    for (const key of ['phone','identity','photo','reason','confirm']) assert.equal(key in saved.values,false)
    assert.equal('reason' in saved,false)
    console.log('PASS stale revision survives switching, refuses overwrite, and explicitly reloads saved data without dropping ineligible fields')
    for (const omitted of ['10000004796','遗失旧证','办理说明']) {
      assert.equal(record.includes(omitted),false,omitted)
    }
    await edit.locator('#name').fill('未保存修改')
    assert.equal(await draftPanel.getByText('已保存当前原件的草稿字段。',{exact:true}).count(),0)
    await reopen(other)
    await intake.getByRole('alert').waitFor()
    assert.equal(await edit.count(),0)
    assert.deepEqual(await storedDrafts(),[saved])
    await navigate('/profile')
    await archive.getByText('还没有经历记录。',{exact:true}).waitFor()
    await enterAward('独立账号记录','2026-06','校实践部')
    await saveConfirmed.click()
    await archived('独立账号记录').getByText('查看用户确认的来源').waitFor()
    await navigate(`/imports/${batch}/forms`)
    await reopen({email,password})
    await open(bName,{notice:alternate.id})
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'沈念秋')
    assert.equal(await edit.locator('#studentId').inputValue(),'00004796')
    assert.equal(await edit.locator('#phone').inputValue(),'')
    assert.equal(await edit.locator('#identity').inputValue(),'')
    assert.equal(await edit.locator('#reason').inputValue(),'')
    await edit.getByRole('button',{name:'预览填写内容',exact:true}).click()
    assert.equal(await preview.getByRole('button',{name:/确认并下载/}).isDisabled(),true)
    assert.equal(await preview.getByLabel('我确认这份文件的填写值和文件名').isChecked(),false)
    console.log('PASS explicit device draft restores after same-owner login without private fields or prior confirmation')

    await remove(b)
    const newer = await upload(bName,docxMime,replacement)
    assert.notEqual(newer.id,b.id)
    await reopen({email,password})
    await open(bName,{notice:alternate.id})
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'')
    await page.getByText('对照已移除或改版的草稿',{exact:true}).click()
    await page.getByRole('combobox',{name:/旧草稿/}).selectOption({index:1})
    await page.getByRole('checkbox',{name:/姓名 · 沈念秋/}).check()
    await page.getByRole('button',{name:'带入选中的旧值'}).click()
    assert.equal(await edit.locator('#name').inputValue(),'沈念秋')
    assert.equal(await edit.locator('#studentId').inputValue(),'')
    page.once('dialog',dialog=>dialog.accept())
    await draftPanel.getByRole('button',{name:'清除本批次保存的草稿'}).click()
    await draftPanel.getByText('本批次保存的草稿已清除。',{exact:true}).waitFor()
    assert.deepEqual(await storedDrafts(),[])
    assert.equal(await edit.locator('#name').inputValue(),'沈念秋')
    await draftPanel.getByRole('button',{name:'保存当前草稿'}).click()
    await draftPanel.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    assert.equal((await storedDrafts()).length,1)
    const beforeInvalidSave = await storedDraftState()
    const [beforeNameClear] = beforeInvalidSave.records
    assert.equal(beforeNameClear.values.name,'沈念秋')
    await edit.locator('#name').fill('字'.repeat(13))
    await draftPanel.getByRole('button',{name:'保存当前草稿'}).click()
    await draftPanel.getByRole('alert').filter({hasText:'保存草稿失败：姓名不符合模板要求'}).waitFor()
    assert.deepEqual(await storedDraftState(),beforeInvalidSave)
    console.log('PASS IndexedDB overlong name save is rejected without changing the saved value or revision')

    await edit.locator('#name').fill('')
    await draftPanel.getByRole('button',{name:'保存当前草稿'}).click()
    await draftPanel.getByText('已保存当前原件的草稿字段。',{exact:true}).waitFor()
    const [afterNameClear] = await storedDrafts()
    assert.deepEqual(afterNameClear.values,{})
    assert.equal(afterNameClear.revision,beforeNameClear.revision+1)
    console.log('PASS IndexedDB explicit name clear commits and advances the draft revision')

    await fill({...examples.photo,name:'沈念秋',studentId:'00004796',reason:docxReason})
    const beforeAnalysis = await call(batchPath,{token})
    assert.equal(beforeAnalysis.case_id,null)
    const otherTab = await context.newPage()
    try {
      await blocked('关联事项已变化',async ()=>{
        const response = await otherTab.request.post(backend+batchPath+'/analyze',{
          headers:{Authorization:'Bearer '+token},
        })
        assert.equal(response.status(),200)
        const {data:afterAnalysis} = await response.json()
        assert.ok(afterAnalysis.case_id)
        assert.equal(afterAnalysis.revision,beforeAnalysis.revision)
        assert.deepEqual(afterAnalysis.sources.map(source=>source.id),beforeAnalysis.sources.map(source=>source.id))
      })
    } finally { await otherTab.close() }
    await allFields()
    assert.equal(await edit.locator('#name').inputValue(),'沈念秋')
    console.log('PASS analysis after confirmation invalidates the previous case association without losing input')

    await navigate('/profile')
    await archived(awardTitle).getByText('查看用户确认的来源').waitFor()
    assert.equal(await archived('独立账号记录').count(),0)
    page.once('dialog',dialog=>dialog.accept())
    await archived(awardTitle).getByRole('button',{name:'删除经历'}).click()
    await archived(awardTitle).waitFor({state:'detached'})
    await archived(pendingTitle).filter({hasText:'待确认'}).waitFor()
    const previousXlsx = unzipSync(new Uint8Array(await readFile(path.join(out,'顾景禾_00003180_奖学金.xlsx'))))
    assert.ok(strFromU8(previousXlsx['xl/worksheets/sheet1.xml']).includes(awardTitle))
    await page.locator('#app').evaluate(root=>root.__vue_app__.config.globalProperties.$router.push('/me'))
    page.once('dialog',dialog=>dialog.accept())
    await page.getByRole('button',{name:'退出登录',exact:true}).click()
    await page.waitForURL(url=>url.pathname==='/auth/login')
    assert.deepEqual(await storedDrafts(),[])
    const remaining = await page.evaluate(async ([first,second])=>{
      const {loadExperiences} = await import('/src/features/experience/archive.ts')
      return Promise.all([first,second].map(async id=>(await loadExperiences(id)).map(entry=>entry.title)))
    },[owner,other.id])
    assert.deepEqual(remaining,[[],['独立账号记录']])
    console.log('PASS archives survive reload, stay account-scoped, delete leaves exported file intact, and logout clears only current owner')
    console.log('PASS replacement stays blank until manual carry, batch clear preserves live inputs, logout clears saved drafts')

    const local = await browser.newPage()
    local.setDefaultTimeout(10000)
    await local.goto(base+'/forms/import')
    const text = local.getByLabel('通知正文')
    await text.waitFor()
    await local.context().setOffline(true)
    await text.fill('办事通知\n请分别提交两份表格，申请人签字。')
    const picker = local.getByLabel(/选择申请表原件/)
    const localFile = (name,buffer)=>({name,mimeType:xlsxMime,buffer})
    await picker.setInputFiles([localFile('原件甲.xlsx',scholarship),localFile('原件乙.xlsx',scholarship)])
    const inspect = () => local.getByRole('button',{name:'核对通知与附件'}).click()
    const openLocal = async()=>{
      await local.getByRole('radio',{name:/原件乙/}).check()
      await local.getByLabel('我已核对通知原文和需人工办理的要求').check()
      await local.getByRole('button',{name:'按此通知填写选中原表'}).click()
      await local.getByRole('button',{name:'显示并编辑整张表单'}).click()
    }
    await inspect()
    await openLocal()
    await local.locator('#name').fill('秦知远')
    const modified = Buffer.from(scholarship)
    modified[modified.length-1]^=1
    await picker.setInputFiles([localFile('原件乙.xlsx',scholarship),localFile('原件甲.xlsx',modified)])
    await inspect()
    await openLocal()
    assert.equal(await local.locator('#name').inputValue(),'秦知远')
    assert.equal(await local.getByRole('radio',{name:/原件甲/}).count(),0)
    console.log('PASS offline reselection preserves unchanged B after a same-name change and reorder')
  } finally {
    await browser.close()
  }
}

run().catch(error=>{console.error(error);process.exitCode=1})
