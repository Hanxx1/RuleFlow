<script setup lang="ts">
import type {ImportSourceListItem} from '../../types/product';
withDefaults(defineProps<{sources:(ImportSourceListItem&{technical?:string})[];removable?:boolean;editable?:boolean}>(),{removable:true});
defineEmits<{remove:[id:string];edit:[id:string]}>();
function icon(kind:string){return kind==='url'?'/assets/icons/files/file_link.svg':kind==='file'?'/assets/icons/actions/icon_attach.svg':'/assets/icons/status/icon_info.svg'}
</script>

<template>
  <div class="import-source-list"><article v-for="item in sources" :key="item.id" :class="['import-source-row',{'import-source-row--failed':item.status==='failed'}]"><span class="import-source-row__icon"><img :src="icon(item.kind)" alt=""></span><span><button v-if="editable&&['text','url'].includes(item.id)" class="c02-source-edit" type="button" @click="$emit('edit',item.id)">{{item.label}} · 编辑</button><strong v-else>{{item.label}}</strong><small>{{item.detail}}</small><small v-if="item.status" class="import-source-row__status">{{item.status==='failed'?'处理失败':item.status==='completed'?'已建立证据':item.status==='ready'?'可分析 · 已保存':item.status}}</small><small v-if="item.error" class="c02-source-warning">{{item.error}}</small><details v-if="item.technical"><summary>错误详情</summary><code>{{item.technical}}</code></details></span><button v-if="removable&&item.removable!==false" type="button" :aria-label="`移除${item.label}`" @click="$emit('remove',item.id)"><img src="/assets/icons/actions/icon_delete.svg" alt=""></button></article></div>
</template>

<style scoped>
.import-source-row .c02-source-edit{display:block;width:auto;max-width:100%;height:auto;min-height:40px;border-radius:0;white-space:normal;overflow-wrap:anywhere;font-size:14px}
.import-source-row strong{font-size:14px}.import-source-row small{font-size:12px;line-height:1.5;color:var(--color-text-secondary)}.import-source-row small.c02-source-warning{color:var(--color-text-primary)}.import-source-row--failed .import-source-row__status{color:var(--color-text-primary)!important}.import-source-row>button{min-width:40px;min-height:40px}
.import-source-list{min-width:0}.import-source-row{min-width:0;overflow-wrap:anywhere}.import-source-row>span{min-width:0}.import-source-row--failed{background:var(--color-warning-soft);border-color:var(--color-warning)}.c02-source-warning{color:var(--color-text-primary)}.c02-source-edit{border:0;background:none;color:var(--color-primary-strong);font:inherit;font-weight:700;text-align:left;min-height:40px;padding:0}.import-source-row details{font-size:12px;margin-top:8px}.import-source-row summary{cursor:pointer;min-height:36px}.import-source-row code{white-space:pre-wrap}
</style>
