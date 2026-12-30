const fs=require('node:fs'), path=require('node:path')
const {chromium}=require('playwright')
const {buildSync}=require('node:module').createRequire(path.resolve(__dirname,'../mobile/package.json'))('esbuild')
async function test(){
  const dir=process.argv[2]
  const bundle=buildSync({stdin:{contents:"export * from './src/features/formDemo/genericForm';export {unzipSync,strFromU8} from 'fflate'",resolveDir:path.resolve(__dirname,'../mobile')},bundle:true,write:false,globalName:'api'})
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
    const page=await browser.newPage({viewport:{width:393,height:852}})
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    for(const ext of ['docx','xlsx']){
      const name=fs.readdirSync(dir).find(n=>n.endsWith('.'+ext)&&!n.startsWith('~'))
      console.log(await page.evaluate(async ([name,data])=>{
        const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
        const form=api.inspectGenericForm(bytes,name)
        const excel=form.format==='xlsx'
        const mapping={form,choices:{},section:form.sections.find(s=>s.id.endsWith(':6'))?.id}
        const check=(ok,msg)=>{if(!ok)throw Error(msg)}
        const values={name:'测试学生',studentId:'0020240316'}
        if(excel){
          check(mapping.section && !form.fields.some(f=>f.id==='phone'),'缺少学生分区或误选经办电话')
          check(!api.canWriteMapping({form,choices:{}}),'必须先选行')
        }else Object.assign(values,{reason:'参与校园无障碍地图项目并获二等奖，完成图书馆导览志愿服务24小时。',academicYear:'2025-2026'})
        for(const f of api.mappedFields(mapping)) mapping.choices[f.field.id]=values[f.field.id]?'0':'manual'
        const scenario=api.genericScenario(mapping,false)
        const fields=api.mappedFields(mapping).map(f=>[f.field.id,f.slot?.where])
        check(api.canWriteMapping(mapping),JSON.stringify(fields))
        const output=api.exportGenericForm(mapping,scenario,values,'核验')
        const part=excel?'xl/worksheets/sheet1.xml':'word/document.xml'
        const parse=b=>new DOMParser().parseFromString(api.strFromU8(api.unzipSync(b)[part]),'application/xml')
        const before=parse(bytes),after=parse(new Uint8Array(await output.blob.arrayBuffer()))
        for(const value of Object.values(values))check(after.documentElement.textContent.includes(value),'字段未写入 '+JSON.stringify(fields))
        if(excel){
          const cells=d=>Array.from(d.getElementsByTagNameNS('*','c'))
          const old=cells(before)
          cells(after).forEach((c,i)=>{
            const ref=c.getAttribute('r')
            if(ref==='B6'||ref==='C6')check(c.textContent===(ref==='B6'?values.name:values.studentId),'行错位')
            else check(c.isEqualNode(old[i]),'误改 '+ref)
          })
        }else{
          for(const reason of ['过'.repeat(600),'第一行\n第二行']){
            let blocked=false
            try{api.exportGenericForm(mapping,scenario,{...values,reason},'核验')}catch{blocked=true}
            check(blocked,'未拦截固定行高溢出')
          }
        }
        return [form.format,form.sections.length,fields]
      },[name,fs.readFileSync(path.join(dir,name),'base64')]))
    }
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
