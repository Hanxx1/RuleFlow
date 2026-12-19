<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import {layoutDays,gridEvidence,gridKind,minuteLabel,type GridItem,type Segment} from './scheduleGrid';

const props=defineProps<{sample?:boolean;incomplete?:boolean;items:GridItem[];days:string[];selected?:string;evidence:Record<string,string>}>();
const emit=defineEmits<{select:[item:GridItem,trigger:HTMLElement];overlap:[segments:Segment[],trigger:HTMLElement];day:[day:string]}>();
const scroller=ref<HTMLElement|null>(null);
const layout=computed(()=>layoutDays(props.items,props.days));
const week=computed(()=>props.days.length>1);
const total=computed(()=>layout.value.days.reduce((count,day)=>count+day.segments.length,0));
type Group={start:number;end:number;segments:Segment[]};
const displayDays=computed(()=>layout.value.days.map(day=>{
  const groups:Group[]=[];
  if(week.value){
    for(const s of day.segments){
      const last=groups[groups.length-1];
      if(last && s.start<last.end){last.end=Math.max(last.end,s.end);last.segments.push(s)}
      else groups.push({start:s.start,end:s.end,segments:[s]});
    }
  }
  return {...day,groups:groups.filter(g=>g.segments.length>1),
    visible:week.value?groups.filter(g=>g.segments.length===1).map(g=>g.segments[0]):day.segments};
}));
const hourHeight=68;
const columns=computed(()=>`39px repeat(${props.days.length},minmax(0,1fr))`);
function position(s:{start:number;end:number;lane?:number;lanes?:number}){
  const lanes=s.lanes??1;
  return {top:s.start*hourHeight/60+'px',height:(s.end-s.start)*hourHeight/60+'px',
    left:`calc(${(s.lane??0)*100/lanes}% + 1px)`,width:`calc(${100/lanes}% - 2px)`};
}
function weekday(day:string){return '日一二三四五六'[new Date(day+'T00:00:00Z').getUTCDay()]}
function needsReview(item:GridItem){return !item.evidence_ids.length||item.evidence_ids.some(id=>!gridEvidence(item,id,props.evidence))}
function status(s:Segment){return [needsReview(s.item)?'待核对':'',s.conflict?'重叠':''].filter(Boolean).join(' · ')}
function select(item:GridItem,e:Event){emit('select',item,e.currentTarget as HTMLElement)}
onMounted(()=>{if(scroller.value)scroller.value.scrollTop=8*hourHeight});
</script>
<template>
  <div class="time-grid-shell" :style="{'--columns':columns,'--hour-height':hourHeight+'px'}">
    <p v-if="layout.errors.length" class="notice notice--danger" role="alert">{{layout.errors.join('；')}}</p>
    <p v-if="!incomplete && !total" class="grid-empty" role="status">{{week?'本周':'当天'}}没有{{sample?'样例':''}}安排</p>
    <div class="grid-card">
      <div class="grid-head">
        <span class="zone">上海<br>时间</span>
        <button v-for="day in days" :key="day" class="grid-date" :class="{chosen:day===selected}" type="button"
          :aria-label="'查看'+day+'日视图'" @click="emit('day',day)">周{{weekday(day)}}<b>{{Number(day.slice(8))}}</b></button>
      </div>
      <div ref="scroller" class="grid-scroll" tabindex="0" role="region" aria-label="24 小时时间网格">
        <div class="grid-canvas">
          <div class="grid-ruler"><span v-for="h in 24" :key="h" :style="{top:(h-1)*hourHeight+'px'}">{{minuteLabel((h-1)*60)}}</span></div>
          <div v-for="day in displayDays" :key="day.day" class="grid-day" :data-day="day.day">
            <button v-for="s in day.visible" :key="s.item.id" class="grid-block"
              :class="['grid-block--'+s.item.kind,{week,tiny:s.end-s.start<20}]" :style="position(s)" :data-item="s.item.id"
              :aria-label="[gridKind(s.item),s.item.title,minuteLabel(s.start)+'至'+minuteLabel(s.end),status(s)].filter(Boolean).join(' ')"
              @click="select(s.item,$event)">
              <template v-if="s.end-s.start>=20">
                <strong>{{s.item.title}}</strong>
                <span v-if="!week && s.end-s.start>=60">{{minuteLabel(s.start)}}–{{minuteLabel(s.end)}}</span>
                <span v-if="s.end-s.start>=36 && status(s)">{{status(s)}}</span>
              </template>
            </button>
            <button v-for="g in day.groups" :key="g.start" class="grid-block grid-overlap" :style="position(g)" :data-overlap-count="g.segments.length"
              :aria-label="day.day+' '+minuteLabel(g.start)+'至'+minuteLabel(g.end)+'，'+g.segments.length+'项时间重叠，展开安排'"
              @click="emit('overlap',g.segments,$event.currentTarget as HTMLElement)">
              <strong>{{g.segments.length}} 项</strong><span>重叠</span><span v-if="g.segments.some(s=>needsReview(s.item))">待核对</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    <details v-if="total" :key="days.join(',')" class="grid-index">
      <summary>时段索引 <span>{{total}} 个时段</span></summary>
      <section v-for="day in displayDays.filter(d=>d.segments.length)" :key="day.day">
        <h3>{{day.day}} · 周{{weekday(day.day)}}</h3>
        <button v-for="s in day.segments" :key="s.item.id" :data-index-item="s.item.id" @click="select(s.item,$event)">
          <span>{{minuteLabel(s.start)}}–{{minuteLabel(s.end)}} · {{gridKind(s.item)}}</span>
          <strong>{{s.item.title}}</strong><span v-if="status(s)">{{status(s)}}</span>
        </button>
      </section>
    </details>
  </div>
</template>
<style scoped>
.time-grid-shell { min-width:0; margin-top:10px; }
.grid-card,.grid-index,.grid-empty { background:var(--color-surface); border:1px solid var(--color-border); border-radius:var(--radius-md); }
.grid-card { overflow:hidden; }
.grid-empty { padding:10px 12px; margin-bottom:10px; }
.grid-head,.grid-canvas { display:grid; grid-template-columns:var(--columns); }
.grid-head { align-items:stretch; background:#eff7f4; border-bottom:1px solid var(--color-border); }
.zone { align-self:center; text-align:center; color:#50665f; font-size:11px; }
.grid-date { min-height:46px; padding:0; min-width:0; border:0; border-left:1px solid var(--color-border); background:transparent; color:inherit; font-size:12px; cursor:pointer; }
.grid-date b { display:block; font-size:14px; }
.grid-date.chosen { background:var(--color-primary-soft); color:var(--color-primary-strong); }
.grid-scroll { height:clamp(275px,44dvh,420px); overflow:auto; overscroll-behavior:contain; scrollbar-width:none; }
.grid-scroll::-webkit-scrollbar { display:none; }
.grid-canvas { height:calc(24 * var(--hour-height)); }
.grid-day,.grid-ruler { position:relative; min-width:0; }
.grid-ruler { background:#f8fbfa; font-size:11px; color:#536a65; font-variant-numeric:tabular-nums; }
.grid-ruler span { position:absolute; right:3px; }
.grid-day { border-left:1px solid #deebe6; background:linear-gradient(to bottom,#d9e7e1 1px,transparent 1px 50%,#eff4f2 50% calc(50% + 1px),transparent calc(50% + 1px)); background-size:100% var(--hour-height); }
.grid-block { position:absolute; box-sizing:border-box; display:flex; flex-direction:column; align-items:flex-start; gap:1px; overflow:hidden; min-width:0; min-height:0; padding:3px 4px; text-align:left; cursor:pointer; border:1px solid; border-left-width:3px; border-radius:5px; font-size:12px; line-height:1.25; }
.grid-block strong,.grid-block span { flex-shrink:0; max-width:100%; overflow:hidden; overflow-wrap:anywhere; }
.grid-block strong { font-size:13px; }
.grid-block:not(.week) strong { white-space:nowrap; text-overflow:ellipsis; }
.grid-block--course { color:#234e70; border-color:#7c9fba; background:#e5eff7; }
.grid-block--task { color:#175b4b; border-color:#55a58b; background:#ddf3e9; }
.grid-block--busy { color:#35464e; border-color:#95a3a8; background:#edf1f2; }
.grid-block.week { padding-inline:2px; border-left-width:2px; }
.grid-block.week strong { font-size:12px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
.grid-block.tiny { padding:0; border-width:1px; }
.grid-overlap { align-items:center; padding-inline:1px; background:#e7ebfa; color:#344575; border-color:#8290bb; }
.grid-index { margin-top:10px; padding:0 12px; }
.grid-index summary { display:flex; align-items:center; gap:8px; min-height:44px; cursor:pointer; font-weight:650; }
.grid-index summary::-webkit-details-marker { display:none; }
.grid-index summary span { margin-left:auto; color:var(--color-text-secondary); font-size:12px; }
.grid-index summary::after { content:'⌄'; }
.grid-index[open] summary::after { content:'⌃'; }
.grid-index h3 { margin:10px 0; font-size:14px; }
.grid-index button { display:grid; gap:2px; width:100%; min-height:48px; padding:9px 0; border:0; border-top:1px solid var(--color-border); text-align:left; overflow-wrap:anywhere; background:transparent; color:inherit; cursor:pointer; }
.grid-index button span { font-size:13px; color:var(--color-text-secondary); }
</style>
