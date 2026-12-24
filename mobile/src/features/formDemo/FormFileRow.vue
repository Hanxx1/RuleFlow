<script setup lang="ts">
import {computed} from 'vue'

const props = defineProps<{name:string; description?:string}>()
const icon = computed(()=>{
  const extension = props.name.split('.').pop()?.toLowerCase()
  if (extension === 'docx' || extension === 'doc') return 'word'
  if (extension === 'xlsx' || extension === 'xls') return 'excel'
  if (extension === 'pdf') return 'pdf'
  if (extension && ['png','jpg','jpeg'].includes(extension)) return 'image'
  return 'other'
})
</script>

<template>
  <div class="b02-file">
    <img :src="'/assets/icons/files/file_'+icon+'.svg'" width="36" height="40" alt="">
    <div class="b02-file-copy">
      <strong>{{ name }}</strong>
      <small v-if="description">{{ description }}</small>
    </div>
    <slot/>
  </div>
</template>
