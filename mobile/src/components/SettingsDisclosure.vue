<script setup lang="ts">
defineProps<{label:string;icon?:string}>();
const open=defineModel<boolean>('open',{default:false});
</script>

<template>
  <details class="settings-disclosure" :open="open">
    <summary class="settings-row" @click.prevent="open=!open">
      <span v-if="icon" class="settings-row__icon"><img :src="icon" alt=""></span>
      <b class="settings-row__copy">{{label}}</b>
      <img class="settings-row__chevron" src="/assets/icons/status/icon_chevron.svg" alt="">
    </summary>
    <div class="settings-disclosure__body"><slot/></div>
  </details>
</template>

<style scoped>
.settings-disclosure + .settings-disclosure { border-top: 1px solid #edf2f1; }
.settings-disclosure > summary { min-height: 49px; list-style: none; font-size: 14px; cursor: pointer; }
.settings-disclosure > summary::-webkit-details-marker { display: none; }
.settings-disclosure > summary:focus-visible { outline-offset: -3px; }
.settings-disclosure > summary .settings-row__chevron { transform: rotate(90deg); }
.settings-disclosure[open] > summary .settings-row__chevron { transform: rotate(-90deg); }
.settings-disclosure__body { padding: 0 13px 14px; }
</style>
