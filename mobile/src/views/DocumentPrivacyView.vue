<script setup lang="ts">
import {computed, onMounted, onBeforeUnmount, ref} from 'vue';
import {useRoute} from 'vue-router';
import {api, apiBlob} from '../core/http';
import AppHeader from '../components/AppHeader.vue';
import AppState from '../components/AppState.vue';
import EvidenceViewer from '../components/EvidenceViewer.vue';

const route = useRoute();
const id = String(route.params.id);
const document = ref<any>(null);
const scan = ref<any>(null);
const selected = ref<string[]>([]);
const consent = ref(false);
const busy = ref(false);
const loading = ref(true);
const error = ref('');
const errorKind = ref<'scan' | 'copy' | ''>('');
const copy = ref<any>(null);
const copyUrl = ref('');
const action = ref<'scan' | 'copy' | ''>('');
const resultOpen = ref(false);
const format = computed(() => document.value?.mime === 'application/pdf' ? 'PDF' : document.value?.mime?.startsWith('image/') ? '图片' : '文件');
const fileIcon = computed(() => document.value?.mime === 'application/pdf' ? 'file_pdf.svg' : document.value?.mime?.startsWith('image/') ? 'file_image.svg' : 'file_other.svg');
const disabledReason = computed(() => busy.value ? '正在处理，请稍候' : !selected.value.length ? '请先选择需要遮盖的敏感项' : !consent.value ? '请确认遮盖范围' : '已核对所选范围');

onMounted(() => {
  window.scrollTo(0, 0);
  void loadDocument();
});
onBeforeUnmount(clearCopyUrl);

function clearCopyUrl() {
  if (copyUrl.value) URL.revokeObjectURL(copyUrl.value);
  copyUrl.value = '';
}

async function loadDocument() {
  loading.value = true;
  error.value = '';
  errorKind.value = '';
  try {
    document.value = await api('/api/v1/documents/' + id);
  } catch (e: any) {
    document.value = null;
    error.value = e.message || '文件读取失败';
  } finally {
    loading.value = false;
  }
}

async function detect() {
  if (busy.value) return;
  busy.value = true;
  action.value = 'scan';
  error.value = '';
  errorKind.value = '';
  scan.value = null;
  selected.value = [];
  consent.value = false;
  copy.value = null;
  clearCopyUrl();
  try {
    scan.value = await api(`/api/v1/documents/${id}/privacy/scan`, {method: 'POST'});
  } catch (e: any) {
    errorKind.value = 'scan';
    error.value = e.message || '扫描失败';
  } finally {
    busy.value = false;
    action.value = '';
  }
}

async function redact() {
  if (busy.value || !scan.value || !selected.value.length || !consent.value) return;
  busy.value = true;
  action.value = 'copy';
  error.value = '';
  errorKind.value = '';
  copy.value = null;
  clearCopyUrl();
  try {
    const generated = await api(`/api/v1/documents/${id}/redact`, {
      method: 'POST',
      body: JSON.stringify({revision: scan.value.revision, finding_ids: selected.value, consent: true}),
    });
    const blob = await apiBlob(`/api/v1/document-copies/${generated.id}/content`);
    copy.value = generated;
    copyUrl.value = URL.createObjectURL(blob);
  } catch (e: any) {
    errorKind.value = 'copy';
    error.value = e.message || '副本生成或读取失败';
  } finally {
    busy.value = false;
    action.value = '';
  }
}
function showOriginal() {
  const details = window.document.getElementById('privacy-original-details') as HTMLDetailsElement | null;
  if (details) details.open = true;
  requestAnimationFrame(() => details?.scrollIntoView({behavior: 'smooth', block: 'start'}));
}
</script>
<template>
  <div class="page page--utility document-privacy">
    <AppHeader title="文件隐私与脱敏" subtitle="扫描并核对敏感内容，再决定是否生成副本。" />

    <AppState v-if="loading" kind="loading" title="正在读取文件" />
    <AppState v-else-if="!document" kind="offline" title="文件暂时无法读取" :description="error || '请核对文件权限后重试。'">
      <button class="button button--secondary" type="button" @click="loadDocument">重试读取</button>
    </AppState>

    <template v-else>
      <p v-if="error" class="notice notice--danger" role="alert">{{ errorKind === 'scan' ? '扫描失败：' : '副本生成或读取失败：' }}{{ error }}</p>

      <section class="surface-card privacy-original" aria-labelledby="privacy-original-title">
        <div class="privacy-file">
          <img class="privacy-file-icon" :src="'/assets/icons/files/' + fileIcon" alt="">
          <div><h2 id="privacy-original-title">{{ document.name }}</h2><p>{{ format }} 原件 · {{ scan ? '已完成本次扫描' : '待扫描' }}</p></div>
        </div>
        <div v-if="scan" class="privacy-file-actions"><button class="text-button" type="button" @click="showOriginal">查看原件，核对遮盖范围</button><button class="text-button privacy-rescan" type="button" :disabled="busy" @click="detect">重新扫描</button></div>
        <details id="privacy-original-details" class="privacy-original-details">
          <summary>{{ scan ? '展开原件预览' : '查看原件，核对遮盖范围' }}</summary>
          <EvidenceViewer :evidence="{document_id: id, page: 1, preview_available: ['image/png', 'image/jpeg', 'application/pdf'].includes(document.mime)}" />
        </details>
      </section>

      <section v-if="!scan && !copyUrl" class="privacy-intro">
        <div class="privacy-scan-intro"><h2>检查文件中的敏感内容</h2><p>扫描可能提示需要遮盖的敏感信息，由你核对并选择处理范围。</p><button class="button button--primary button--block" type="button" :disabled="busy" @click="detect">{{ action === 'scan' ? '正在扫描…' : error ? '重新扫描' : '扫描敏感内容' }}</button></div>
        <p v-if="action === 'scan'" class="privacy-progress" role="status">正在检查文件中的敏感内容</p>
        <p class="privacy-note"><strong>处理前须知</strong><br>原件不会改变。扫描结果可能存在遗漏，生成副本前仍需人工核对姓名、地址、二维码等敏感内容。</p>
      </section>

      <section v-if="copyUrl" class="surface-card privacy-copy" aria-labelledby="privacy-copy-title">
        <span class="text-label">已生成脱敏副本</span><h2 id="privacy-copy-title">下载并复查</h2>
        <p>请下载后检查遮盖效果及文件完整性。</p>
        <div class="privacy-file privacy-copy-file"><img class="privacy-file-icon" :src="'/assets/icons/files/' + (copy.mime === 'image/png' ? 'file_image.svg' : 'file_pdf.svg')" alt=""><div><strong>{{ `privacy-safe.${copy.mime === 'image/png' ? 'png' : 'pdf'}` }}</strong><small>脱敏副本 · {{ copy.mime === 'image/png' ? 'PNG' : 'PDF' }}</small></div></div>
        <img v-if="copy.mime === 'image/png'" :src="copyUrl" alt="脱敏副本预览">
        <a class="button button--primary button--block" :href="copyUrl" :download="`privacy-safe.${copy.mime === 'image/png' ? 'png' : 'pdf'}`">下载脱敏副本</a>
        <p class="privacy-note">扫描可能存在遗漏。下载后仍需人工复查，原件保留不变。</p>
        <details @toggle="resultOpen = ($event.target as HTMLDetailsElement).open"><summary>回看本次扫描结果</summary><p>下方保留本次发现项和所选范围。</p></details>
      </section>

      <section v-if="scan && (!copyUrl || resultOpen)" class="privacy-stage" aria-labelledby="privacy-scan-title">
        <div class="privacy-section-heading">
          <div>
            <span class="text-label">敏感项核对</span>
            <h2 id="privacy-scan-title">{{ scan.findings.length ? `发现 ${scan.findings.length} 项建议核对` : '未检测到敏感项' }}</h2>
          </div>
          <span v-if="scan.findings.length" class="privacy-count">已选 {{ selected.length }} 项</span>
        </div>
        <p>请展开原件，对照每项内容确认是否需要遮盖。</p>

        <div class="surface-card privacy-findings">
          <details class="privacy-risk"><summary>扫描说明与风险分数</summary><p>内部风险提示 {{ scan.risk_score }}/100。此分数由规则启发式估算，不是泄露概率。</p></details>
          <div v-if="scan.findings.length" class="privacy-finding-list">
            <label v-for="finding in scan.findings" :key="finding.id" class="privacy-finding" :class="{'privacy-finding--selected':selected.includes(finding.id)}">
              <input v-model="selected" type="checkbox" :value="finding.id">
              <span>
                <strong>{{ finding.label }}</strong>
                <small>{{ finding.page ? `第 ${finding.page} 页` : '文字定位' }} · {{ finding.location_quality === 'line' ? '整行定位' : '没有可靠区域坐标' }}</small>
                <span class="privacy-finding-preview">{{ finding.preview }}</span>
                <span v-if="finding.location_quality === 'line'" class="privacy-impact"><strong>将遮盖整行</strong>该行其他文字也可能被遮盖。</span>
                <span v-else class="privacy-impact">缺少可靠区域坐标，请对照原件人工核对。</span>
                <button class="text-button privacy-view-original" type="button" @click.prevent="showOriginal">查看原件，核对遮盖范围</button>
              </span>
            </label>
          </div>
          <p v-else class="privacy-no-findings">当前规则未发现支持识别的敏感信息，这不代表绝对安全。请继续人工核查原件。</p>
        </div>
      </section>

      <section v-if="scan?.findings.length && (!copyUrl || resultOpen)" class="surface-card privacy-confirm" aria-labelledby="privacy-confirm-title">
        <div class="privacy-section-heading"><h2 id="privacy-confirm-title">生成脱敏副本</h2><strong>已选 {{ selected.length }} 项</strong></div>
        <p>副本会永久遮盖所选区域，原件保留不变。</p>
        <label class="consent-row">
          <input v-model="consent" type="checkbox">
          <span>我已核对所选区域，同意生成脱敏副本。</span>
        </label>
        <button class="button button--primary button--block" type="button" :disabled="busy || !selected.length || !consent" @click="redact">{{ action === 'copy' ? '正在生成副本…' : '生成已遮盖副本' }}</button>
        <p class="privacy-disabled-reason" role="status">{{ disabledReason }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.document-privacy { display: grid; align-content: start; gap: var(--space-4); }
.document-privacy :deep(.app-header) { margin-bottom: 0; }
.privacy-original { min-width: 0; padding: var(--space-4); }
.privacy-section-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
.privacy-section-heading h2, .privacy-confirm h2, .privacy-copy h2 { margin-top: 4px; font-size: 17px; line-height: 1.4; overflow-wrap: anywhere; }
.privacy-note { margin: var(--space-3) 0; padding: 10px 12px; border-radius: var(--radius-sm); background: var(--color-warning-soft); color: var(--color-text-primary); font-size: 12px; }
.privacy-stage > p { margin-top: 5px; font-size: 12px; }
.privacy-scan-button { margin-top: var(--space-3); }
.privacy-findings { margin-top: var(--space-3); padding: var(--space-4); }
.privacy-original-details{margin-top:var(--space-3);padding-top:var(--space-3);border-top:1px solid var(--color-border)}
.privacy-original-details summary,.privacy-risk summary{cursor:pointer;color:var(--color-primary-strong);font-size:12px;font-weight:700}
.privacy-original-details :deep(.evidence-viewer){margin-top:var(--space-3)}
.privacy-risk p{margin-top:var(--space-2);font-size:12px}
.privacy-finding-list { margin-top: var(--space-3); border-top: 1px solid var(--color-border); }
.privacy-finding { display: flex; align-items: flex-start; gap: 10px; min-width: 0; padding: 12px 0; border-bottom: 1px solid var(--color-border); cursor: pointer; }
.privacy-finding > span { display: grid; min-width: 0; gap: 3px; }
.privacy-finding strong { font-size: 13px; }
.privacy-finding small { color: var(--color-text-secondary); font-size: 11px; }
.privacy-finding-preview { color: var(--color-text-primary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.privacy-no-findings { margin-top: var(--space-3); font-size: 12px; }
.privacy-confirm, .privacy-copy { padding: var(--space-4); }
.privacy-confirm > p, .privacy-copy > p { margin-top: 6px; font-size: 12px; }
.privacy-confirm .consent-row { margin: var(--space-4) 0; font-size: 12px; }
.privacy-copy > img { display: block; width: 100%; height: auto; margin-top: var(--space-3); border-radius: var(--radius-sm); }
.privacy-copy .button { margin-top: var(--space-4); }
.privacy-file { display:flex; align-items:center; gap:12px; min-width:0; }
.privacy-file > div { min-width:0; }
.privacy-file h2,.privacy-file strong { display:block; margin:0; font-size:16px; line-height:1.4; overflow-wrap:anywhere; }
.privacy-file p,.privacy-file small { display:block; margin:3px 0 0; color:var(--color-text-secondary); font-size:12px; }
.privacy-file-icon { width:42px; height:42px; flex:none; }
.privacy-file-actions { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-top:var(--space-3); padding-top:var(--space-3); border-top:1px solid var(--color-border); }
.privacy-file-actions button { padding:3px 0; }
.privacy-rescan { color:var(--color-text-secondary); font-weight:400; }
.privacy-original-details { scroll-margin-top:16px; }
.privacy-scan-intro { padding:var(--space-4); border-radius:var(--radius-md); background:var(--color-primary-soft, #dcf5ee); }
.privacy-scan-intro h2 { margin:0; font-size:17px; }
.privacy-scan-intro p { font-size:13px; line-height:1.5; }
.privacy-scan-intro .button { margin-top:var(--space-3); }
.privacy-progress { text-align:center; font-size:12px; }
.privacy-note { line-height:1.55; }
.privacy-stage .privacy-section-heading { align-items:center; }
.privacy-count,.privacy-confirm .privacy-section-heading strong { white-space:nowrap; font-size:12px; color:var(--color-primary-strong); }
.privacy-finding-list { border:0; margin-top:0; }
.privacy-finding { padding:var(--space-3); margin-top:var(--space-3); border:1px solid var(--color-border); border-radius:var(--radius-md); background:#fff; }
.privacy-finding--selected { border-color:var(--color-primary-strong); }
.privacy-finding input { width:18px; height:18px; flex:none; accent-color:var(--color-primary-strong); }
.privacy-finding > span { flex:1; }
.privacy-finding strong { font-size:14px; }
.privacy-impact { display:grid; gap:2px; padding:9px 10px; margin-top:6px; border-radius:var(--radius-sm); background:var(--color-warning-soft); font-size:12px; line-height:1.5; }
.privacy-impact strong { font-size:12px; }
.privacy-view-original { width:max-content; max-width:100%; margin-top:7px; padding:0; text-align:left; }
.privacy-risk { margin-bottom:var(--space-2); }
.privacy-confirm .privacy-section-heading h2 { margin:0; }
.privacy-disabled-reason { text-align:center; color:var(--color-text-secondary); }
.privacy-copy-file { margin-top:var(--space-3); padding:12px; border-radius:var(--radius-sm); background:var(--color-primary-soft, #edf6f4); }
.privacy-copy > details { margin-top:var(--space-4); }
.privacy-copy > details summary { color:var(--color-primary-strong); font-size:12px; font-weight:700; cursor:pointer; }
@media(max-width:350px) { .privacy-section-heading { flex-wrap:wrap; } .privacy-file-actions { flex-wrap:wrap; } }
</style>
