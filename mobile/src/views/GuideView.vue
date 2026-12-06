<script setup lang="ts">
import {computed,nextTick,ref,watch} from 'vue';
import {useRoute,useRouter} from 'vue-router';
import AppHeader from '../components/AppHeader.vue';
import SettingsDisclosure from '../components/SettingsDisclosure.vue';
import SettingsGroup from '../components/SettingsGroup.vue';
import SettingsRow from '../components/SettingsRow.vue';
import {guideGroups,guideTopic,quickStart,searchGuide,type GuideTopic} from '../content/guide';

const route=useRoute(),router=useRouter();
const query=ref(''),quickOpen=ref(false),opened=ref(new Set<GuideTopic>());
const results=computed(()=>searchGuide(query.value));
const searching=computed(()=>Boolean(query.value.trim()));
const visibleGroups=computed(()=>guideGroups.map(group=>({
  ...group, chapters:results.value.chapters.filter(chapter=>group.topics.includes(chapter.id)),
})).filter(group=>group.chapters.length));
const returnTo=computed(()=>{
  const from=typeof route.query.from==='string'?route.query.from:'';
  if(!/^\/(?!\/)/.test(from))return '/home';
  const resolved=router.resolve(from);
  return resolved.matched.length&&resolved.path!=='/guide'?from:'/home';
});
const helpTo=computed(()=>router.resolve(returnTo.value).path==='/help'?returnTo.value:
  {path:'/help',query:{from:route.fullPath}});

function groupFor(topic:GuideTopic){
  return guideGroups.find(group=>group.topics.includes(topic))?.id;
}

function resetGroups(){
  const topic=guideTopic(route.query.topic);
  const group=topic?groupFor(topic):route.query.topic!==undefined?'import':undefined;
  opened.value=new Set(searching.value?visibleGroups.value.map(item=>item.id):group?[group]:[]);
}

function setGroup(id:GuideTopic,open:boolean){
  if(open)opened.value.add(id);
  else opened.value.delete(id);
}

async function focusChapter(topic:GuideTopic){
  if(typeof document==='undefined')return;
  await nextTick();
  const heading=document.getElementById('guide-'+topic);
  heading?.scrollIntoView({block:'start'});
  heading?.focus({preventScroll:true});
}

watch(query,resetGroups);
watch(()=>route.query.topic,value=>{
  query.value='';
  resetGroups();
  const topic=guideTopic(value);
  if(topic)void focusChapter(topic);
},{immediate:true});

async function chooseTopic(topic:GuideTopic){
  query.value='';
  if(route.query.topic!==topic){
    await router.replace({path:'/guide',query:{...route.query,topic}});
    return;
  }
  resetGroups();
  await focusChapter(topic);
}
</script>

<template>
  <div class="page page--guide">
    <div class="guide-topbar">
      <AppHeader title="使用指南" :back-to="returnTo" back-label="返回原页面"/>
    </div>

    <div class="guide-quick settings-group__card">
      <div class="guide-quick__overview">
        <h2>快速上手</h2>
        <p>导入 <span>→</span> 核对 <span>→</span> 确认 <span>→</span> 执行</p>
      </div>
      <SettingsDisclosure v-model:open="quickOpen" label="查看完整流程">
        <ol class="guide-flow">
          <li v-for="step in quickStart" :key="step.title">
            <button type="button" class="text-button" @click="chooseTopic(step.topic)">{{step.title}}</button>
            <p>{{step.description}}</p>
          </li>
        </ol>
      </SettingsDisclosure>
    </div>

    <section class="guide-browser" aria-labelledby="guide-directory-title">
      <h2 id="guide-directory-title">功能指南</h2>
      <div class="guide-search">
        <img src="/assets/icons/actions/icon_search.svg" alt="">
        <input v-model="query" type="search" aria-label="搜索指南" placeholder="搜索指南" maxlength="100" aria-controls="guide-results">
        <button v-if="query" class="text-button" type="button" @click="query=''">清空</button>
      </div>
      <p v-if="searching" class="guide-search-status" role="status">找到 {{results.chapters.length}} 个章节、{{results.faqs.length}} 个常见问题</p>

      <div id="guide-results">
        <div v-if="visibleGroups.length" class="settings-group__card">
          <SettingsDisclosure v-for="group in visibleGroups" :key="group.id" :id="'guide-group-'+group.id" :label="group.title" :icon="group.icon"
                              :open="opened.has(group.id)" @update:open="setGroup(group.id,$event)">
            <article v-for="chapter in group.chapters" :key="chapter.id" class="guide-chapter">
              <h3 :id="'guide-'+chapter.id" tabindex="-1">{{chapter.title}}</h3>
              <p>{{chapter.summary}}</p>
              <ol class="guide-steps">
                <li v-for="step in chapter.steps" :key="step.title">
                  <h4>{{step.title}}</h4>
                  <p>{{step.description}}</p>
                </li>
              </ol>
              <p class="guide-result">{{chapter.result}}</p>
              <ul class="guide-notes">
                <li v-for="note in chapter.notes" :key="note">{{note}}</li>
              </ul>
              <RouterLink class="text-link guide-chapter__link" :to="chapter.action.to">{{chapter.action.label}} <span aria-hidden="true">›</span></RouterLink>
            </article>
          </SettingsDisclosure>
        </div>

        <SettingsGroup v-if="searching&&results.faqs.length" title="匹配的常见问题">
          <SettingsDisclosure v-for="faq in results.faqs" :key="faq.id" :label="faq.question" :open="true">
            <p>{{faq.answer}}</p>
            <button class="text-button guide-chapter__link" type="button" @click="chooseTopic(faq.topic)">查看对应操作</button>
          </SettingsDisclosure>
        </SettingsGroup>
        <p v-if="searching&&!visibleGroups.length&&!results.faqs.length" class="guide-empty">没有匹配内容。试试更短的关键词。</p>
      </div>
    </section>

    <div class="settings-group__card guide-links">
      <SettingsRow label="体验内置样例" value="离线演示" icon="/assets/icons/features/icon_我的事项.svg" to="/cases/demo-assessment/analysis"/>
      <SettingsRow label="帮助与反馈" icon="/assets/icons/features/icon_帮助反馈.svg" :to="helpTo"/>
    </div>
  </div>
</template>

<style scoped>
.page--guide { min-height: 0; overflow: visible; }
.guide-topbar { position: sticky; z-index: 30; top: 0; margin: calc(-16px - env(safe-area-inset-top)) -16px 12px; padding: calc(16px + env(safe-area-inset-top)) 16px 12px; background: var(--color-background); }
.guide-topbar :deep(.app-header) { margin-bottom: 0; }
.guide-quick { display: flex; flex-direction: column; background: #edf8f4; }
.guide-quick__overview { padding: 13px 13px 0; }
.guide-quick__overview h2, .guide-browser>h2 { font-size: 16px; }
.guide-quick__overview p { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 6px; color: var(--color-primary-strong); font-size: 14px; }
.guide-quick__overview p span { color: var(--color-text-secondary); }
.guide-quick :deep(summary) { min-height: 44px; }
.guide-flow, .guide-steps, .guide-notes { display: grid; gap: 9px; margin: 4px 0 0; padding-inline-start: 21px; }
.guide-flow li, .guide-steps li { padding-inline-start: 2px; }
.guide-flow .text-button { font-size: 14px; font-weight: 700; text-align: start; }
.guide-flow p { margin-top: 2px; font-size: 13px; }
.guide-browser, .guide-links { margin-top: 17px; }
.guide-browser>h2 { margin: 0 3px 8px; }
.guide-search { display: flex; align-items: center; gap: 8px; min-width: 0; margin-bottom: 9px; padding: 0 12px; border: 1px solid var(--color-border); border-radius: 12px; background: #fff; }
.guide-search:focus-within { outline: 2px solid var(--color-primary); outline-offset: 1px; }
.guide-search img { width: 19px; height: 19px; }
.guide-search input { flex: 1; width: 0; min-width: 0; min-height: 42px; margin: 0; padding: 6px 0; border: 0; background: transparent; font-size: 16px; }
.guide-search input:focus { box-shadow: none; outline: none; }
.guide-search input::-webkit-search-cancel-button { display: none; }
.guide-search .text-button { min-height: 40px; font-size: 13px; }
.guide-search-status, .guide-empty { margin: 4px 3px 9px; font-size: 13px; }
#guide-results { font-size: 13px; }
.guide-chapter { padding-top: 9px; border-top: 1px solid var(--color-border); }
.guide-chapter+.guide-chapter { margin-top: 13px; }
.guide-chapter h3 { scroll-margin-top: 88px; margin-bottom: 5px; font-size: 15px; }
.guide-chapter h4 { margin: 0 0 2px; font-size: 13px; }
.guide-steps, .guide-result, .guide-notes { margin-top: 12px; }
.guide-result { padding: 8px 10px; border-radius: 8px; background: var(--color-surface-secondary); }
.guide-notes { color: var(--color-text-secondary); line-height: 1.65; }
.guide-chapter__link { display: inline-flex; align-items: center; min-height: 38px; margin-top: 4px; }
.guide-links :deep(.settings-row) { min-height: 51px; }
</style>
