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
    <summary>查看依据</summary>
    <blockquote v-for="(quote, i) in quotes.filter(Boolean)" :key="i">{{quote}}</blockquote>
    <template v-if="quotes.includes('')">
      <small>待核对</small>
      <RouterLink v-if="caseId" class="text-link" :to="'/cases/'+encodeURIComponent(caseId)+'/sources'">查看事项来源</RouterLink>
    </template>
  </details>
  <small v-else class="source-pending">待核对</small>
</template>

<style scoped>
.source-detail summary {
  width: fit-content;
  min-height: 32px;
  align-content: center;
  color: var(--color-primary-strong);
  font-size: var(--text-caption);
  cursor: pointer;
}
.source-detail blockquote { margin: var(--space-1) 0; overflow-wrap: anywhere; }
.source-detail small, .source-pending { color: var(--color-text-secondary); font-size: var(--text-caption); }
</style>
