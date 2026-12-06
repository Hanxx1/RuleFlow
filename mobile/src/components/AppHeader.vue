<script setup lang="ts">
import type {RouteLocationRaw} from 'vue-router';
defineProps<{title:string;subtitle?:string;backTo?:RouteLocationRaw;backLabel?:string}>();
</script>

<template>
  <header class="app-header" :class="{'app-header--leading':backTo||$slots.leading}">
    <RouterLink v-if="backTo" :to="backTo" class="icon-button icon-button--plain app-header__back" :aria-label="backLabel||'返回'">←</RouterLink>
    <slot v-else name="leading"/>
    <div class="app-header__copy">
      <h1>{{title}}</h1>
      <p v-if="subtitle">{{subtitle}}</p>
    </div>
    <div v-if="$slots.action" class="app-header__action"><slot name="action"/></div>
  </header>
</template>

<style scoped>
.app-header--leading { align-items: center; gap: 8px; }
.app-header--leading .app-header__copy { flex: 1; }
.app-header__back { flex: none; }
</style>
