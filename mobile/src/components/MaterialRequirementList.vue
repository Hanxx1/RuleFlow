<script setup lang="ts">
import EvidenceLink from './EvidenceLink.vue';
defineProps<{items:any[]}>();
defineEmits<{evidence:[item:any]}>();
</script>
<template><div class="requirement-list"><article v-for="item in items" :key="item.id||item.title"><div><strong>{{item.title}}</strong><small v-if="item.state">{{item.state==='missing'?'待准备':'状态待核对'}}</small></div><EvidenceLink v-if="item.evidence_ids?.length" @open="$emit('evidence',item)"/></article></div></template>

<style scoped>article{display:flex;gap:12px;align-items:flex-start}article>div{flex:1;min-width:0;overflow-wrap:anywhere}small{display:block}</style>
