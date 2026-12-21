<script setup lang="ts">
import {computed} from 'vue';
import {useCasesStore} from '../cases/store';

const props = defineProps<{ids?: string[]; caseId?: string | null}>();
const cases = useCasesStore();
const quotes = computed(() => {
  const evidence = props.caseId && cases.selected?.id === props.caseId ? cases.resources?.evidence : [];
  return (props.ids ?? []).map(id => {
    const source = evidence?.find((entry: {id: string}) => entry.id === id);
    return source?.text || source?.quote || '';
  });
});
</script>

<template>
  <details v-if="quotes.length" class="source-detail">
    <summary>
      <svg class="ev-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
      </svg>
      <span>查看依据</span>
    </summary>
    <div class="source-body">
      <blockquote v-for="(quote, i) in quotes.filter(Boolean)" :key="i">{{quote}}</blockquote>
      <div v-if="quotes.includes('')" class="source-missing">
        <span class="source-badge">待核对</span>
        <RouterLink v-if="caseId" class="text-link" :to="'/cases/'+encodeURIComponent(caseId)+'/sources'">查看事项来源</RouterLink>
      </div>
    </div>
  </details>
  <span v-else class="source-badge">待核对</span>
</template>

<style scoped>
.source-detail { min-width: 0; }
.source-detail summary {
  list-style: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 3px 9px;
  border-radius: 8px;
  background: #e9f6f3;
  color: var(--color-primary-strong);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  user-select: none;
}
.source-detail summary::-webkit-details-marker { display: none; }
.source-detail summary::after {
  content: '⌄';
  font-size: 11px;
  line-height: 1;
  transition: transform .15s ease;
}
.source-detail[open] summary::after { transform: rotate(180deg); }
.ev-icon { width: 13px; height: 13px; flex: none; }
.source-body { display: grid; gap: 6px; margin-top: 7px; }
.source-detail blockquote {
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid var(--color-primary);
  border-radius: 0 9px 9px 0;
  background: #f3faf8;
  color: #355057;
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.source-missing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.source-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--color-warning-soft);
  color: #8c550c;
  font-size: 11px;
  font-weight: 700;
}
</style>
