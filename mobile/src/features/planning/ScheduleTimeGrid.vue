<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import {layoutDays,gridEvidence,gridKind,minuteLabel,type GridItem,type Segment} from './scheduleGrid';

const props=defineProps<{sample?:boolean;incomplete?:boolean;items:GridItem[];days:string[];selected?:string;evidence:Record<string,string>}>();
const emit=defineEmits<{select:[item:GridItem,trigger:HTMLElement];overlap:[segments:Segment[],trigger:HTMLElement];day:[day:string]}>();
const scroller=ref<HTMLElement|null>(null);
const layout=computed(()=>layoutDays(props.items,props.days));
const week=computed(()=>props.days.length>1);
const total=computed(()=>layout.value.days.reduce((count,day)=>count+day.segments.length,0));
const displayDays=computed(()=>layout.value.days);
const hourHeight=computed(()=>76);
const columns=computed(()=>`${week.value?34:44}px repeat(${props.days.length},minmax(0,1fr))`);
function position(s:{start:number;end:number;lane?:number;lanes?:number}){
  const lanes=s.lanes??1;
  const h=hourHeight.value;
  const rawTop=s.start*h/60;
  const rawHeight=(s.end-s.start)*h/60;
  const insetY=rawHeight>=18 ? 2 : 0;
  const insetX=week.value ? 2 : 4;
  return {
    top:(rawTop+insetY)+'px',
    height:Math.max(4,rawHeight-insetY*2)+'px',
    left:`calc(${(s.lane??0)*100/lanes}% + ${insetX}px)`,
    width:`calc(${100/lanes}% - ${insetX*2}px)`,
  };
}
function weekday(day:string){return '日一二三四五六'[new Date(day+'T00:00:00Z').getUTCDay()]}
function needsReview(item:GridItem){return !item.evidence_ids.length||item.evidence_ids.some(id=>!gridEvidence(item,id,props.evidence))}
function status(s:Segment){return needsReview(s.item)?'待核对':''}
function select(item:GridItem,e:Event){emit('select',item,e.currentTarget as HTMLElement)}
onMounted(()=>{if(scroller.value)scroller.value.scrollTop=8*hourHeight.value});
</script>
<template>
  <div class="time-grid-shell" :style="{'--columns':columns,'--hour-height':hourHeight+'px'}">
    <p v-if="layout.errors.length" class="notice notice--danger" role="alert">{{layout.errors.join('；')}}</p>
    <p v-if="!incomplete && !total" class="grid-empty" role="status">{{week?'本周':'当天'}}没有{{sample?'样例':''}}安排</p>
    <div class="grid-card">
      <div class="grid-head" :class="{week}">
        <span class="zone">{{week?'时间':'上海'}}<br v-if="!week">{{week?'':'时间'}}</span>
        <button v-for="day in days" :key="day" class="grid-date" :class="{chosen:day===selected}" type="button"
          :aria-label="'查看'+day+'日视图'" @click="emit('day',day)">{{week?weekday(day):'周'+weekday(day)}}<b>{{Number(day.slice(8))}}</b></button>
      </div>
      <div ref="scroller" class="grid-scroll" tabindex="0" role="region" aria-label="24 小时时间网格">
        <div class="grid-canvas" :class="{week}">
          <div class="grid-ruler"><span v-for="h in 24" :key="h" :style="{top:(h-1)*hourHeight+'px'}">{{minuteLabel((h-1)*60)}}</span></div>
          <div v-for="day in displayDays" :key="day.day" class="grid-day" :data-day="day.day">
            <button v-for="s in day.segments" :key="s.item.id" class="grid-block"
              :class="[
                'grid-block--'+s.item.kind,
                {
                  week,
                  'week-short': week && s.end-s.start<45,
                  compact:!week && s.end-s.start>=25 && s.end-s.start<60,
                  tiny:s.end-s.start<20
                }
              ]"
              :style="position(s)" :data-item="s.item.id"
              :aria-label="[gridKind(s.item),s.item.title,minuteLabel(s.start)+'至'+minuteLabel(s.end),status(s)].filter(Boolean).join(' ')"
              @click="select(s.item,$event)">
              <template v-if="!week && s.end-s.start>=60">
                <div class="grid-block__top">
                  <strong>{{s.item.title}}</strong>
                  <span v-if="status(s)" class="grid-block__tag">{{status(s)}}</span>
                </div>
                <span class="grid-block__meta">{{minuteLabel(s.start)}}–{{minuteLabel(s.end)}} · {{gridKind(s.item)}}</span>
              </template>
              <template v-else-if="!week && s.end-s.start>=25">
                <strong>{{s.item.title}}</strong>
                <span class="grid-block__inline">
                  <span class="grid-block__meta">{{minuteLabel(s.start)}}–{{minuteLabel(s.end)}}</span>
                  <span v-if="s.end-s.start>=36 && status(s)" class="grid-block__tag">{{status(s)}}</span>
                </span>
              </template>
              <template v-else-if="s.end-s.start>=20">
                <strong>{{s.item.title}}</strong>
                <span v-if="s.end-s.start>=36 && status(s)" class="grid-block__tag">{{status(s)}}</span>
              </template>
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
          <strong>{{s.item.title}}</strong><span v-if="status(s)" class="index-tag">{{status(s)}}</span>
        </button>
      </section>
    </details>
  </div>
</template>
<style scoped>
.time-grid-shell { min-width:0; margin-top:10px; }
.grid-card,.grid-index,.grid-empty { background:var(--color-surface); border:1px solid var(--color-border); border-radius:var(--radius-md); box-shadow:var(--shadow-card); }
.grid-card { overflow:hidden; }
.grid-empty { padding:10px 12px; margin-bottom:10px; font-size:13px; color:var(--color-text-secondary); }
.grid-head,.grid-canvas { display:grid; grid-template-columns:var(--columns); }
.grid-head { align-items:stretch; background:#eff7f4; border-bottom:1px solid var(--color-border); }
.zone { align-self:center; text-align:center; color:#50665f; font-size:10.5px; line-height:1.2; }
.grid-date { min-height:48px; padding:5px 0; min-width:0; border:0; border-left:1px solid #e7f0ed; background:transparent; color:var(--color-text-secondary); font-size:11px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; cursor:pointer; }
.grid-date b { display:grid; place-items:center; min-width:24px; height:22px; padding:0 5px; border-radius:7px; font-size:13px; color:var(--color-text-primary); }
.grid-date.chosen { background:transparent; color:var(--color-primary-strong); font-weight:700; }
.grid-date.chosen b { background:#0d8a74; color:#fff; }
.grid-scroll { height:clamp(300px,46dvh,440px); overflow:auto; overscroll-behavior:contain; scrollbar-width:none; }
.grid-scroll::-webkit-scrollbar { display:none; }
.grid-canvas { height:calc(24 * var(--hour-height)); }
.grid-day,.grid-ruler { position:relative; min-width:0; }
.grid-ruler { background:#f8fbfa; font-size:11px; color:#536a65; font-variant-numeric:tabular-nums; }
.grid-ruler span { position:absolute; right:4px; transform:translateY(2px); }
.grid-day { border-left:1px solid #d8e8e3; background:linear-gradient(to bottom,#dceae5 1px,transparent 1px 50%,#f1f6f4 50% calc(50% + 1px),transparent calc(50% + 1px)); background-size:100% var(--hour-height); }

.grid-block {
  position:absolute;
  box-sizing:border-box;
  display:flex;
  flex-direction:column;
  justify-content:center;
  align-items:stretch;
  gap:3px;
  overflow:hidden;
  min-width:0;
  min-height:0;
  padding:6px 9px;
  text-align:left;
  cursor:pointer;
  border:1px solid;
  border-left-width:4px;
  border-radius:9px;
  font-size:12px;
  line-height:1.25;
  box-shadow:0 2px 6px rgba(16,45,54,.04);
}
.grid-block.compact {
  flex-direction:row;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  padding:0 9px;
}
.grid-block__top {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
  min-width:0;
}
.grid-block__inline {
  display:inline-flex;
  align-items:center;
  gap:5px;
  flex:none;
}
.grid-block strong {
  min-width:0;
  font-size:13px;
  font-weight:750;
  overflow:hidden;
}
.grid-block:not(.week) strong { white-space:nowrap; text-overflow:ellipsis; }
.grid-block__meta {
  font-size:11.5px;
  font-variant-numeric:tabular-nums;
  opacity:.86;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.grid-block__tag {
  flex:none;
  padding:1.5px 6px;
  border-radius:var(--radius-pill);
  font-size:10px;
  font-weight:750;
  white-space:nowrap;
}

.grid-block--course { color:#1a4b7c; border-color:#c7e1fc; border-left-color:#4b92e3; background:#e8f3ff; }
.grid-block--course .grid-block__tag { background:#d3e7fc; color:#1b5996; }
.grid-block--task { color:#0c5244; border-color:#b7e8d9; border-left-color:#1ea88d; background:#e0f7f0; }
.grid-block--task .grid-block__tag { background:#c5eee1; color:#096352; }
.grid-block--busy { color:#47398a; border-color:#dad2fb; border-left-color:#8674db; background:#f1eeff; }
.grid-block--busy .grid-block__tag { background:#e3dcfb; color:#5442a1; }

.grid-head.week { background:var(--color-surface); border-bottom:1px solid #edf3f1; }
.grid-head.week .grid-date { border-left:0; }
.grid-canvas.week .grid-ruler { background:var(--color-surface); font-size:10px; color:var(--color-text-tertiary); }
.grid-canvas.week .grid-day { border-left:0; background:#fafdfc linear-gradient(to bottom,#eaf2f0 1px,transparent 1px); background-size:100% var(--hour-height); }
.grid-block.week {
  justify-content:flex-start;
  align-items:flex-start;
  text-align:left;
  gap:3px;
  padding:5px 4px;
  border:1px solid;
  border-radius:8px;
  box-shadow:0 1px 3px rgba(16,45,54,.04);
}
.grid-block.week.grid-block--course { background:#dff0ff; border-color:#c3e0fd; color:#184c82; }
.grid-block.week.grid-block--task { background:#d9f5ec; border-color:#b5e7d7; color:#0b5646; }
.grid-block.week.grid-block--busy { background:#efecff; border-color:#d9d0fb; color:#47398a; }
.grid-block.week .grid-block__tag {
  padding:1px 4px;
  font-size:9px;
  font-weight:650;
}
.grid-block.week.grid-block--course .grid-block__tag { background:rgba(24,76,130,.1); color:#1b5694; }
.grid-block.week.grid-block--task .grid-block__tag { background:rgba(11,86,70,.1); color:#0a6150; }
.grid-block.week.grid-block--busy .grid-block__tag { background:rgba(71,57,138,.1); color:#5342a1; }
.grid-block.week strong {
  font-size:11px;
  line-height:1.28;
  font-weight:700;
  text-align:left;
  display:-webkit-box;
  -webkit-line-clamp:3;
  -webkit-box-orient:vertical;
  overflow-wrap:anywhere;
}
.grid-block.week-short {
  padding:3px 4px;
  gap:1px;
}
.grid-block.week-short strong {
  font-size:10px;
  line-height:1.18;
  -webkit-line-clamp:2;
}
.grid-block.tiny { padding:0; border-width:1px; border-radius:4px; }
.grid-overlap { justify-content:center; align-items:center; padding:2px 1px; background:#e7ebfa; color:#344575; border-color:#97a5cf; border-left-color:#5b6ea8; border-radius:6px; }
.grid-overlap .grid-block__tag { background:#d4dcf5; color:#2b3d70; }

.grid-index { margin-top:10px; padding:0 12px; }
.grid-index summary { list-style:none; display:flex; align-items:center; gap:8px; min-height:44px; cursor:pointer; font-size:13.5px; font-weight:750; }
.grid-index summary::-webkit-details-marker { display:none; }
.grid-index summary span { margin-left:auto; color:var(--color-text-secondary); font-size:12px; font-weight:500; }
.grid-index summary::after { content:'⌄'; color:var(--color-text-secondary); }
.grid-index[open] summary::after { content:'⌃'; }
.grid-index h3 { margin:10px 0 6px; font-size:13px; color:var(--color-primary-strong); }
.grid-index button { display:grid; gap:2px; width:100%; min-height:48px; padding:9px 0; border:0; border-top:1px solid var(--color-border); text-align:left; overflow-wrap:anywhere; background:transparent; color:inherit; cursor:pointer; }
.grid-index button span { font-size:12.5px; color:var(--color-text-secondary); }
.index-tag { width:fit-content; padding:1.5px 6px; border-radius:var(--radius-pill); background:var(--color-warning-soft); color:#8c550c !important; font-size:10.5px !important; font-weight:700; }
</style>
