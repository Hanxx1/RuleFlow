import type {ImportBatch,ImportBatchSource} from '../../types/product';

export function validImportUrl(value:string){
  if(!value.trim())return true;
  try{const url=new URL(value.trim());return ['https:','http:'].includes(url.protocol)&&Boolean(url.hostname)&&!url.username&&!url.password}catch{return false}
}
export function importFileError(files:Pick<File,'name'|'size'>[]){
  if(files.length>10)return '单次最多选择 10 个文件。';
  const allowed=new Set(['pdf','png','jpg','jpeg','txt','html','docx','xlsx','xls']);
  const unsupported=files.find(file=>!allowed.has(file.name.split('.').pop()?.toLowerCase()||''));
  if(unsupported)return `${unsupported.name} 不是当前后端支持的文件类型。`;
  const large=files.find(file=>file.size>(/\.(png|jpe?g)$/i.test(file.name)?10:20)*1024*1024);
  return large?`${large.name} 超过格式大小限制（图片 10 MB，其他文件 20 MB），未加入待导入来源。`:'';
}
export function sourceProblem(source:Pick<ImportBatchSource,'metadata'|'error'>){
  const code=String(source.metadata.error_code||'');
  if(code==='url_dns_failed')return '无法解析网页地址，请核对链接或补充通知正文。';
  const messages:Record<string,string>={url_timeout:'网页读取超时，请核对地址或补充正文。',url_request_failed:'网页连接失败，请核对地址或补充正文。',ATTACHMENT_HTML_RESPONSE:'附件地址返回网页，请核对链接或上传原件。'};
  return messages[code]||'此来源未处理成功，请核对原件或补充其他可用来源。';
}
export function progressTitle(batch:Pick<ImportBatch,'state'|'case_id'>){
  if(['completed','partial_failure'].includes(batch.state))return batch.case_id?'已生成事项':'分析已结束，事项结果待确认';
  return ({draft:'等待开始分析',queued:'已进入分析队列',processing:'正在分析来源',failed:'分析未完成'} as Record<string,string>)[batch.state]||'状态待确认';
}
export function sourceItems(sources:ImportBatchSource[]){
  return sources.map(source=>({id:source.id,kind:source.kind,label:source.name,
    detail:source.kind==='url'?String(source.metadata.final_url||source.metadata.url||'网页链接'):source.kind==='file'?`${source.metadata.mime||'文件'} · ${formatBytes(Number(source.metadata.size||0))}`:`${source.metadata.characters||0} 个字符`,
    status:source.status,error:source.status==='failed'?sourceProblem(source):null,
    // Show only the public error code; raw server errors may contain internal information.
    technical:source.status==='failed'?String(source.metadata.error_code||'source_failed'):undefined}));
}
function formatBytes(size:number){
  if(!size)return '大小未提供';
  if(size<1024)return `${size} B`;
  if(size<1024*1024)return `${(size/1024).toFixed(1)} KB`;
  return `${(size/1024/1024).toFixed(1)} MB`;
}
