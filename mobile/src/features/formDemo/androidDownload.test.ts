import {beforeEach,expect,it,vi} from 'vitest'
const mocks = vi.hoisted(()=>({platform:vi.fn(),save:vi.fn()}))
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:mocks.platform},registerPlugin:()=>({save:mocks.save})}))
import {saveAndroidForm} from './androidDownload'
const file={filename:'申请表.docx',blob:new Blob(['PK'])}
beforeEach(()=>{
  vi.clearAllMocks()
  mocks.platform.mockReturnValue('android')
  vi.stubGlobal('FileReader',class {
    result='data:application/octet-stream;base64,UEs='
    onload=()=>{}
    readAsDataURL(){this.onload()}
  })
})
it('keeps the web download path',async()=>{
  mocks.platform.mockReturnValue('web')
  expect(await saveAndroidForm(file)).toBe(false)
  expect(mocks.save).not.toHaveBeenCalled()
})
it('passes the confirmed bytes and name to Android',async()=>{
  expect(await saveAndroidForm(file)).toBe(true)
  expect(mocks.save).toHaveBeenCalledWith({filename:file.filename,data:'UEs='})
})
it('does not report a failed save as downloaded',async()=>{
  mocks.save.mockRejectedValueOnce(new Error('写入失败'))
  await expect(saveAndroidForm(file)).rejects.toThrow('写入失败')
})
