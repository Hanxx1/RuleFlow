<script setup lang="ts">
withDefaults(defineProps<{label:string;icon:string;to?:string;disabled?:boolean;hint?:string;compact?:boolean}>(),{disabled:false});
</script>

<template>
  <RouterLink v-if="to&&!disabled" :to="to" class="feature-shortcut" :class="{'feature-shortcut--compact':compact}">
    <span class="feature-shortcut__icon"><img :src="icon" alt="" aria-hidden="true"></span>
    <span class="feature-shortcut__label">{{label}}</span>
    <small v-if="hint">{{hint}}</small>
  </RouterLink>
  <div v-else class="feature-shortcut feature-shortcut--disabled" aria-disabled="true">
    <span class="feature-shortcut__icon"><img :src="icon" alt="" aria-hidden="true"></span>
    <span class="feature-shortcut__label">{{label}}</span>
    <small>{{hint||'即将支持'}}</small>
  </div>
</template>

<style scoped>
.feature-shortcut.feature-shortcut--compact {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 10px 2px;
  min-height: 66px;
  background: transparent;
  border-radius: 10px;
  box-shadow: none;
  text-align: center;
}
.feature-shortcut--compact:hover { background: var(--color-primary-soft); }
.feature-shortcut--compact .feature-shortcut__icon { width: 30px; height: 30px; }
.feature-shortcut--compact .feature-shortcut__icon img { width: 30px; height: 30px; }
.feature-shortcut--compact .feature-shortcut__label {
  align-self: auto;
  white-space: normal;
  font-size: 12px;
}
</style>
