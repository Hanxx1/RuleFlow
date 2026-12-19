import {demoPlan} from '../../demo/plan';
import {accountApi} from '../account/request';
import {updateTaskReminders} from '../../core/native/reminders';
import {defineStore} from 'pinia';
import {getSessionGeneration,hasSession} from '../../core/http';
import {loadDemo,loadPublicDemos} from '../../demo/data';
import {loadWorkspace} from '../../services/clientWorkspace';
import {matchLocal} from '../../services/localMatching';
import {useAccountStore} from '../../stores/account';


const profile={student_type:'undergraduate',enrollment_year:2024,college:'示例学院',major:'示例专业'};
export const useCasesStore=defineStore('cases',{state:()=>({items:[] as any[],selected:null as any,plan:null as any,resources:null as any,demo:null as any,publicDemos:null as any[]|null,selectionRequest:0,resourcesRequest:0,listRequest:null as symbol|null,loading:false,error:''}),actions:{
  async applyLocalRelevance(items:any[],current:()=>boolean=()=>true){if(!current())return items;const workspace=await loadWorkspace(useAccountStore().user?.id||'offline');for(let i=0;i<items.length&&current();i+=4)await Promise.all(items.slice(i,i+4).map(async item=>{if(!current())return;try{let r:any;if(item.id.startsWith('demo-public-')){const b=await this.publicBundle(item.id);r={rules:b.rules,evidence:b.blocks}}else if(item.id==='demo-assessment'){const b=await this.ensureDemo();r={rules:b.rules.map((x:any,index:number)=>({...x,kind:index?'action_trigger':'scope',evidence_ids:x.ast.args?.flatMap((a:any)=>a.evidence||[])||x.ast.evidence||[]})),evidence:b.blocks}}else r=await accountApi('/api/v1/cases/'+item.id+'/resources');item.relevance=matchLocal(r,workspace,item.id).relevance}catch{item.relevance='UNKNOWN'}}));return items},
  async applySelectionRelevance(id:string){const owner=useAccountStore().user?.id||'offline',selected=this.selected,resources=this.resources,workspace=await loadWorkspace(owner);if(owner!==(useAccountStore().user?.id||'offline')||this.selected!==selected||selected?.id!==id||!resources||this.resources!==resources)return;const result=matchLocal(resources,workspace,id);selected.relevance=result.relevance;resources.local_evaluation=result;resources.client_profile_revision=workspace.revision},
  async ensurePublicDemos(){if(!this.publicDemos)this.publicDemos=await loadPublicDemos();return this.publicDemos},
  async publicBundle(id:string){const bundles=await this.ensurePublicDemos();const bundle=bundles.find((b:any)=>b.id===id);if(!bundle)throw Error('离线实例不存在');return bundle},
  async ensureDemo(){if(!this.demo)this.demo=await loadDemo(profile);return this.demo},
  async load(filters:Record<string,string|number|undefined>={},isActive:()=>boolean=()=>true){
    const ticket=Symbol(),owner=useAccountStore().user?.id||'offline',generation=getSessionGeneration();
    this.listRequest=ticket;
    const current=()=>this.listRequest===ticket&&isActive()&&generation===getSessionGeneration()&&owner===(useAccountStore().user?.id||'offline');
    if(!current())return;
    this.loading=true;this.error='';
    try{
      let items:any[];
      if(hasSession()){
        const params=new URLSearchParams();Object.entries(filters).forEach(([key,value])=>{if(value!==undefined&&value!=='')params.set(key,String(value))});
        if(!params.has('limit'))params.set('limit','100');
        items=await accountApi('/api/v1/cases?'+params.toString());
      }else{
        const d=await this.ensureDemo();if(!current())return;
        items=[{...d.notice,id:'demo-assessment',category:'academic',relevance:d.relevance,status:'demo',updated_at:'离线示例',task_count:d.tasks.nodes.length,done_task_count:0,progress:0},...(await this.ensurePublicDemos()).map((b:any)=>({...b.notice,updated_at:'公开通知演示',task_count:b.tasks.nodes.length,done_task_count:0,progress:0}))];
        if(filters.q)items=items.filter(item=>item.title.includes(String(filters.q)));
      }
      if(!current())return;
      items.forEach(item=>item.relevance='UNKNOWN');
      try{await this.applyLocalRelevance(items,current)}
      catch{if(!current())return;items.forEach(item=>item.relevance='UNKNOWN')}
      if(current())this.items=items;
    }catch(e:any){if(current())this.error=e.message}
    finally{if(this.listRequest===ticket)this.loading=false}
  },
  async loadOne(id:string){
    const request=++this.selectionRequest,owner=useAccountStore().user?.id||'offline';
    ++this.resourcesRequest;this.loading=true;this.error='';this.selected=null;this.resources=null;
    const current=()=>request===this.selectionRequest&&owner===(useAccountStore().user?.id||'offline');
    try{
      let selected:any;
      if(id.startsWith('demo-public-')){const b=await this.publicBundle(id);selected={...b.notice,task_count:b.tasks.nodes.length,done_task_count:0,progress:0}}
      else if(id==='demo-assessment'){const d=await this.ensureDemo();selected={...d.notice,id,status:'demo',task_count:d.tasks.nodes.length,done_task_count:0,progress:0}}
      else selected=await accountApi('/api/v1/cases/'+id);
      if(!current())return;
      this.selected={...selected,relevance:'UNKNOWN'};return this.selected;
    }catch(e:any){if(current()){this.error=e.message;throw e}}finally{if(current())this.loading=false}
  },
  async loadResources(id:string){
    const request=++this.resourcesRequest,selection=this.selectionRequest,selected=this.selected,owner=useAccountStore().user?.id||'offline';
    if(selected?.id!==id)return;
    let resources:any;
    if(id.startsWith('demo-public-')){const b=await this.publicBundle(id);resources={evidence:b.blocks,rules:b.rules,tasks:b.tasks.nodes,materials:b.materials,facts:b.facts,conflicts:[],analysis:b.analysis}}
    else if(id==='demo-assessment'){const d=await this.ensureDemo();resources={evidence:d.blocks,rules:d.rules.map((x:any,index:number)=>({...x,kind:index?'action_trigger':'scope',label:x.title,evidence_ids:x.ast.evidence||x.ast.args?.flatMap((a:any)=>a.evidence||[])||[]})),tasks:d.tasks.nodes,materials:[],facts:[],conflicts:[]}}
    else resources=await accountApi(`/api/v1/cases/${id}/resources`);
    if(request!==this.resourcesRequest||selection!==this.selectionRequest||this.selected!==selected||owner!==(useAccountStore().user?.id||'offline'))return;
    this.resources=resources;await this.applySelectionRelevance(id);return resources;
  },
  async loadPlan(id:string){
    const selection = this.selectionRequest;
    const owner = useAccountStore().user?.id;
    let plan;
    if (id.startsWith('demo-public-')) {
      const bundle = await this.publicBundle(id);
      const saved = JSON.parse(localStorage.getItem('zhishi-public-demo-tasks') || '{}');
      plan = demoPlan(bundle.tasks.nodes.map((task:any) => ({...task, status:saved[task.id] || task.status})), bundle.tasks.edges);
    } else if (id === 'demo-assessment') {
      const demo = await this.ensureDemo();
      const saved = JSON.parse(localStorage.getItem('zhishi-demo-tasks') || '[]');
      const states = Object.fromEntries(saved.map((task:any) => [task.id, task.status]));
      plan = demoPlan(demo.tasks.nodes.map((task:any) => ({...task, status:states[task.id] || task.status})), demo.tasks.edges);
    } else {
      plan = await accountApi(`/api/v1/cases/${id}/plan`);
    }
    if (this.selectionRequest !== selection || useAccountStore().user?.id !== owner) return;
    this.plan = plan;
    return this.plan;
  },
  async create(title:string,category='other'){if(!hasSession())throw Error('手动创建需先登录；本机模式提供只读离线示例');const x=await accountApi('/api/v1/cases',{method:'POST',body:JSON.stringify({title,category})});this.items.unshift(x);return x},
  async updateCase(id:string,changes:any){
    if(!hasSession())throw Error('离线示例不能编辑事项字段');
    const updated=await accountApi('/api/v1/cases/'+id,{method:'PATCH',body:JSON.stringify(changes)});
    if(this.selected?.id===id)this.selected=updated;
    const index=this.items.findIndex(item=>item.id===id);
    if(index>=0)this.items[index]=updated;
    return updated;
  },
  async setTask(id: string, status: string) {
    if (!hasSession()) {
      const task = this.plan?.ordered_tasks.find((x:any) => x.id === id);
      if (task) task.status = status;
      if (this.selected?.id?.startsWith('demo-public-')) {
        const states = JSON.parse(localStorage.getItem('zhishi-public-demo-tasks') || '{}');
        states[id] = status;
        localStorage.setItem('zhishi-public-demo-tasks', JSON.stringify(states));
      } else {
        localStorage.setItem('zhishi-demo-tasks', JSON.stringify(this.plan?.ordered_tasks || []));
      }
      if (this.selected) await this.loadPlan(this.selected.id);
      return;
    }

    const caseId = this.selected?.id;
    const selection = this.selectionRequest;
    const owner = useAccountStore().user?.id;
    const generation = getSessionGeneration();
    const sameAccount = () => generation === getSessionGeneration() && owner === useAccountStore().user?.id;
    const current = () => sameAccount() && selection === this.selectionRequest && caseId === this.selected?.id;

    await accountApi('/api/v1/tasks/' + id, {method: 'PATCH', body: JSON.stringify({status})});
    if (owner && sameAccount()) {
      const notice = await updateTaskReminders(owner, id, status);
      if (notice && current()) window.alert(notice);
    }
    if (!caseId || !current()) return;
    await this.loadPlan(caseId);
    // loadOne advances selectionRequest, which would invalidate a newer case's pending plan.
    if (current()) await this.loadOne(caseId);
  }
}});
