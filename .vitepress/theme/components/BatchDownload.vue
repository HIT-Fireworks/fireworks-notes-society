<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { ResourceFile } from "../resource-tree";
import { archiveCount, archiveLimit, archivePlan, fileKey, MiB, packageFiles } from "../file-actions";
import { checkCampusDownload, observeCampusNetwork } from "../campus-download-check";

const props = defineProps<{ files: ResourceFile[] }>();
const emit = defineEmits<{ remove: [files: ResourceFile[]]; download: [file: ResourceFile] }>();
const plan = computed(() => archivePlan(props.files));
const running = ref(false);
const notice = ref("");
const failures = ref<ResourceFile[]>([]);
let request: AbortController | undefined;
let stop: (() => void) | undefined;
function cancel(reason: string) {
  if (!request) return;
  request.abort();
  notice.value = reason;
}
onMounted(() => { stop = observeCampusNetwork(() => cancel("网络已变化，打包已停止。请重新检查校园网。")); });
onBeforeUnmount(() => { stop?.(); cancel(""); });

async function downloadBatch(batch: ResourceFile[], index: number) {
  if (running.value) return;
  const controller = new AbortController();
  request = controller;
  running.value = true;
  failures.value = [];
  notice.value = "正在检查校园网连接…";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const until = await checkCampusDownload(controller.signal);
    if (controller.signal.aborted) return;
    if (!(until > Date.now())) {
      notice.value = "未能确认校园网连接。请连接校园网或校园 VPN，保留选择后重试。";
      return;
    }
    timer = setTimeout(() => cancel("校园网校验已过期，请重试。"), until - Date.now());
    notice.value = `正在打包 0 / ${batch.length}`;
    const result = await packageFiles(batch, controller.signal, (n) => { notice.value = `正在打包 ${n} / ${batch.length}`; });
    if (controller.signal.aborted) return;
    if (Date.now() >= until) { notice.value = "校园网校验已过期，请重试。"; return; }
    failures.value = result.failures;
    if (result.archive) {
      const url = URL.createObjectURL(result.archive);
      const link = document.createElement("a");
      link.href = url;
      link.download = `薪火资料-${Date.now()}-${index + 1}${result.failures.length ? '-部分' : ''}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      const failed = new Set(result.failures.map(fileKey));
      emit("remove", batch.filter((file) => !failed.has(fileKey(file))));
    }
    notice.value = result.failures.length
      ? `仅打包 ${result.count} 件，${result.failures.length} 件读取失败，未完成项已保留。`
      : `已生成 ${result.count} 件文件的压缩包。`;
  } catch {
    if (!controller.signal.aborted) notice.value = "打包失败，未完成项已保留，请检查校园网后重试。";
  } finally {
    clearTimeout(timer);
    running.value = false;
    request = undefined;
  }
}
</script>

<template>
  <section v-if="files.length || notice" class="batch" aria-label="批量下载">
    <template v-if="files.length">
      <div class="batch-buttons">
        <strong>已选 {{ files.length }} 件 · {{ (plan.total / MiB).toFixed(2) }} MiB</strong>
        <button v-if="running" type="button" @click="cancel('打包已取消，选择已保留。')">取消打包</button>
        <button v-else type="button" @click="emit('remove', files); notice = ''; failures = []">清空选择</button>
      </div>
      <p>仅打包勾选项，保留仓内路径。共享仓资料可能涉及多门课程。每批最多 {{ archiveCount }} 件、{{ archiveLimit / MiB }} MiB，需校园网或校园 VPN。</p>
      <div class="batch-buttons">
        <button v-for="(batch, i) in plan.batches" :key="i" type="button" class="archive-download" :disabled="running" @click="downloadBatch(batch, i)">
          {{ plan.batches.length > 1 ? `下载第 ${i + 1} 批` : '打包下载' }} · {{ batch.length }} 件 ZIP
        </button>
      </div>
      <div v-for="file in plan.oversized" :key="fileKey(file)">
        超出单包限制：{{ file.name }} <button type="button" :disabled="running" @click="emit('download', file)">单独下载</button>
      </div>
    </template>
    <p v-if="notice" role="status">{{ notice }}</p>
    <details v-if="failures.length"><summary>查看失败文件</summary>
      <p v-for="file in failures" :key="fileKey(file)">{{ file.path }}</p>
      <button type="button" :disabled="running" @click="downloadBatch(failures, 0)">仅重试失败项</button>
    </details>
  </section>
</template>

<style scoped>
.batch { padding:14px; margin:12px 0; border:1px solid var(--vp-c-divider); border-radius:10px; font-size:14px; overflow-wrap:anywhere; }
.batch p { margin:6px 0; font-size:13px; color:var(--vp-c-text-2); }
.batch-buttons { display:flex; align-items:center; gap:6px 12px; flex-wrap:wrap; }
button { padding:8px; color:var(--vp-c-brand-1); border-radius:8px; }
.archive-download { min-height:44px; background:var(--vp-c-bg-soft); font-weight:600; }
button:disabled { opacity:.65; cursor:wait; }
</style>
