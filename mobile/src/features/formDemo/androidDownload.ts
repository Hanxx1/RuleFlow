import { Capacitor, registerPlugin } from '@capacitor/core'

const downloads = registerPlugin<{
  getSdkVersion(): Promise<{sdkInt:number}>
  save(input:{filename:string,data:string}):Promise<void>
}>('FormDownload')
export async function saveAndroidForm(file:{blob:Blob,filename:string}) {
  if (Capacitor.getPlatform() !== 'android') return false
  // MediaStore.Downloads was introduced in Android 10 (API 29).
  const {sdkInt} = await downloads.getSdkVersion()
  if (sdkInt < 29) return false
  if (file.blob.size > 24*1024*1024) throw new Error('文件超过 24 MB，无法保存。')
  const data = await new Promise<string>((resolve,reject)=>{
    const reader = new FileReader()
    reader.onload = ()=>resolve(String(reader.result).split(',')[1])
    reader.onerror = ()=>reject(new Error('读取导出内容失败。'))
    reader.readAsDataURL(file.blob)
  })
  await downloads.save({filename:file.filename,data})
  return true
}
