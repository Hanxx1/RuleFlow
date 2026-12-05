import {reactive} from 'vue';
import {api} from '../../core/http';

export type PreviewQuote={source_id:string;document_id:string|null;line_id:string|null;quote:string};
export type PreviewCandidate={preview_id:string;title:string;eligibility:'UNKNOWN';source_refs:PreviewQuote[];
  analysis:{summary:string;materials:{title:string}[];tasks:{title:string}[];questions:string[]};
  dates:{quote:string}[];review_reasons:string[]};
export type CandidatePreview={batch_id:string;batch_revision:number;selected_source_ids:string[];
  persisted:false;candidates:PreviewCandidate[]};
export type PreviewRequest=(batch:string,revision:number,selected:string[],signal:AbortSignal)=>Promise<CandidatePreview>;

export const requestCandidatePreview:PreviewRequest=(batch,revision,selected,signal)=>api(
  `/api/v1/import-batches/${encodeURIComponent(batch)}/candidate-previews`,
  {method:'POST',signal,body:JSON.stringify({expected_revision:revision,source_ids:selected,consent:true})},false);

function errorMessage(error:unknown){
  const code=(error as {code?:string})?.code;
  const messages:Record<string,string>={
    CANDIDATE_PREVIEW_DISABLED:'多事项预览暂未开放，请联系联调负责人。',
    CANDIDATE_SOURCE_STALE:'来源已变化，请重新读取批次后预览。',
    CANDIDATE_ANALYSIS_UNAVAILABLE:'模型服务不可用，请稍后重试。',
    CANDIDATE_CAPABILITY_UNAVAILABLE:'本次输入涉及课程，课程多目标识别尚待接入。',
    CANDIDATE_PRIVACY_REVIEW_REQUIRED:'请先核对来源中的隐私内容。',
    CANDIDATE_CALL_LIMIT:'事项数量超过本次上限，请减少选择的来源。',
    CANDIDATE_DEADLINE_EXCEEDED:'预览超时，未保存结果；重新发起会再次调用模型。',
  };
  return messages[code||'']||'预览未完成，请核对网络、登录和来源后主动重试。重新发起可能再次产生模型费用。';
}

export function createCandidatePreviewState(request:PreviewRequest=requestCandidatePreview){
  const state=reactive({busy:false,error:'',result:null as CandidatePreview|null});
  let generation=0,controller:AbortController|null=null;
  function reset(){generation++;controller?.abort();controller=null;state.busy=false;state.error='';state.result=null}
  async function run(batch:string,revision:number,selected:string[],consent:boolean){
    if(state.busy)return;
    reset();
    if(!consent||!selected.length||selected.length>20){state.error='请选择1至20个来源，并确认本次模型处理。';return}
    const current=generation;
    controller=new AbortController();state.busy=true;
    try{
      const result=await request(batch,revision,[...selected],controller.signal);
      if(current!==generation)return;
      if(result.batch_id!==batch||result.batch_revision!==revision||result.persisted!==false
        ||JSON.stringify(result.selected_source_ids)!==JSON.stringify(selected)){
        state.error='返回结果与当前来源不一致，请重新读取批次。';return;
      }
      state.result=result;
    }catch(error){if(current===generation)state.error=errorMessage(error)}
    finally{if(current===generation){state.busy=false;controller=null}}
  }
  return {state,run,reset};
}
