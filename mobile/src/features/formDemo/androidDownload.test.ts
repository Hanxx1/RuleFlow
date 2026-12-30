import {beforeEach,expect,it,vi} from 'vitest'
const mocks = vi.hoisted(()=>({platform:vi.fn(),getSdkVersion:vi.fn(),save:vi.fn()}))
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:mocks.platform},registerPlugin:()=>({getSdkVersion:mocks.getSdkVersion,save:mocks.save})}))
import {saveAndroidForm} from './androidDownload'
const file={filename:'申请表.docx',blob:new Blob(['PK'])}
beforeEach(()=>{
  vi.clearAllMocks()
  mocks.platform.mockReturnValue('android')
  mocks.getSdkVersion.mockResolvedValue({sdkInt:29})
  vi.stubGlobal('FileReader',class {
    result='data:application/octet-stream;base64,UEs='
    onload=()=>{}
    readAsDataURL(){this.onload()}
  })
})
it('keeps the web download path',async()=>{
  mocks.platform.mockReturnValue('web')
  expect(await saveAndroidForm(file)).toBe(false)
  expect(mocks.getSdkVersion).not.toHaveBeenCalled()
  expect(mocks.save).not.toHaveBeenCalled()
})
it.each([22,28])('uses the original download path on Android API %i before reading bytes',async sdkInt=>{
  mocks.getSdkVersion.mockResolvedValue({sdkInt})
  const read = vi.spyOn(FileReader.prototype,'readAsDataURL')
  expect(await saveAndroidForm(file)).toBe(false)
  expect(read).not.toHaveBeenCalled()
  expect(mocks.save).not.toHaveBeenCalled()
})
it.each([29,34])('passes the confirmed bytes and name to Android API %i',async sdkInt=>{
  mocks.getSdkVersion.mockResolvedValue({sdkInt})
  expect(await saveAndroidForm(file)).toBe(true)
  expect(mocks.save).toHaveBeenCalledWith({filename:file.filename,data:'UEs='})
})
it('does not report a failed save as downloaded',async()=>{
  mocks.save.mockRejectedValueOnce(new Error('写入失败'))
  await expect(saveAndroidForm(file)).rejects.toThrow('写入失败')
})
