<script setup lang="ts">
import {RouterLink,type RouteLocationRaw} from 'vue-router';

withDefaults(defineProps<{label:string;description?:string;value?:string;icon:string;to?:RouteLocationRaw;action?:boolean;disabled?:boolean}>(),{disabled:false});
defineEmits<{activate:[]}>();
</script>

<template>
  <component v-if="(to||action)&&!disabled" :is="to?RouterLink:'button'" v-bind="to?{to}:{type:'button'}"
             class="settings-row" @click="action&&$emit('activate')">
    <span class="settings-row__icon"><img :src="icon" alt="" aria-hidden="true"></span>
    <span class="settings-row__copy"><b>{{label}}</b><small v-if="description">{{description}}</small></span>
    <span v-if="value" class="settings-row__value">{{value}}</span>
    <img class="settings-row__chevron" src="/assets/icons/status/icon_chevron.svg" alt="">
  </component>
  <div v-else class="settings-row settings-row--disabled" aria-disabled="true">
    <span class="settings-row__icon"><img :src="icon" alt="" aria-hidden="true"></span>
    <span class="settings-row__copy"><b>{{label}}</b><small>{{description||'请查看能力说明'}}</small></span>
    <span class="coming-tag">受限</span>
  </div>
</template>

<style scoped>
button.settings-row {
  width: 100%;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.settings-row + button.settings-row { border-top: 1px solid #edf2f1; }
button.settings-row:focus-visible { outline-offset: -3px; }
.settings-row__value {
  flex: none;
  max-width: 58%;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
