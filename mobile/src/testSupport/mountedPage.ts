import * as Vue from 'vue';
import {createRenderer,h,nextTick,ssrContextKey} from 'vue';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc';
import {vi} from 'vitest';
export function memory():Storage{const values=new Map<string,string>();return {get length(){return values.size},getItem:k=>values.get(k)??null,setItem:(k,v)=>{values.set(k,v)},removeItem:k=>{values.delete(k)},clear:()=>values.clear(),key:n=>[...values.keys()][n]??null}}
export function environment(){
 const storage=memory(),events=new EventTarget();vi.stubGlobal('Document',class {});vi.stubGlobal('ShadowRoot',class {});
 vi.stubGlobal('localStorage',storage);
 vi.stubGlobal('window',{addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),localStorage:storage,sessionStorage:memory(),confirm:vi.fn(()=>true),scrollTo:vi.fn()});
 vi.stubGlobal('document',{body:{style:{}},hidden:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
}
export function capture(component:any,accept:(page:any)=>void,render?:()=>any){return {...component,...(render?{render}:{}),setup(props:any,ctx:any){const page=component.setup(props,ctx);accept(page);return page}}}
const node=(type:string,text=''):any=>({type,text,children:[],props:{},parent:null,style:{},tagName:type.toUpperCase(),addEventListener(){},removeEventListener(){},setAttribute(){},removeAttribute(){},getRootNode(){return document},get options(){return this.children},scrollIntoView(){},focus(){}});
const renderer=createRenderer<any,any>({
 querySelector:()=>node('teleport'),
 insertStaticContent(content,parent,anchor){const n=node('#static',content);n.parent=parent;const at=parent.children.indexOf(anchor);parent.children.splice(at<0?parent.children.length:at,0,n);return [n,n]},
 createElement:tag=>node(tag),createText:text=>node('#text',text),createComment:text=>node('#comment',text),
 setText:(n,text)=>{n.text=text},setElementText:(n,text)=>{n.text=text;n.children=[]},
 patchProp:(n,key,_prev,next)=>{n.props[key]=next},
 insert(n,parent,anchor){if(n.parent){const i=n.parent.children.indexOf(n);if(i>=0)n.parent.children.splice(i,1)}n.parent=parent;const at=parent.children.indexOf(anchor);parent.children.splice(at<0?parent.children.length:at,0,n)},
 remove(n){if(n.parent){const at=n.parent.children.indexOf(n);if(at>=0)n.parent.children.splice(at,1);n.parent=null}},
 parentNode:n=>n.parent,nextSibling:n=>n.parent?.children[n.parent.children.indexOf(n)+1]||null,
});
const renders=new Map<string,any>();
function clientRender(file:string){
 if(renders.has(file))return renders.get(file);
 const source=readFileSync(file,'utf8'),{descriptor}=parse(source,{filename:file});
 if(!descriptor.template)return undefined;
 const bindings=descriptor.scriptSetup?compileScript(descriptor,{id:'mounted-regression'}).bindings:{};
 const result=compileTemplate({source:descriptor.template.content,filename:file,id:'mounted-regression',compilerOptions:{bindingMetadata:bindings}});
 if(result.errors.length)throw Error(String(result.errors[0]));
 // Vitest's node transform supplies SSR setup. Compile the unchanged template
 // for the custom host so real Router guards, mounted hooks and child props run.
 const code=ts.transpileModule(result.code,{compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext}}).outputText.replace(/import \{([^}]+)\} from ["']vue["']/g,(_all,names)=>'const {'+names.replace(/ as /g,':')+'}=Vue').replace('export function render','function render');
 const render=new Function('Vue',code+';return render')(Vue);renders.set(file,render);return render;
}
export function app(component:any){
 const result=renderer.createApp(component);result.provide(ssrContextKey,{});
 result.mixin({beforeCreate(){const instance=(this as any).$,type=instance.type;if(!type.render&&type.__file){const render=clientRender(type.__file);if(render){type.render=render;instance.render=render}}}});
 return result;
}
export const container=()=>node('root');
export function text(n:any):string{return n.text+' '+n.children.map(text).join(' ')}
export async function flush(){for(let tick=0;tick<5;tick++){for(let i=0;i<30;i++)await Promise.resolve();await nextTick()}}
export function deferred<T=any>(){let resolve!:(value:T)=>void,reject!:(reason:any)=>void;const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}}
export const response=(value:any,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
