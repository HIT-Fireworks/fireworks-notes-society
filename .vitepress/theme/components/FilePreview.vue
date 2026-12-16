<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  codeLanguageLabel,
  copyLocation,
  listZipEntries,
  MiB,
  previewKind,
  previewMimeType,
  readFileBytes,
  type ZipEntrySummary,
} from "../file-actions";
import type { ResourceFile } from "../resource-tree";

const props = defineProps<{ file: ResourceFile; startPage: number; signal: AbortSignal }>();
const kind = previewKind(props.file.name);
const pdf = shallowRef<PDFDocumentProxy>();
const canvas = ref<HTMLCanvasElement>();
const frame = ref<HTMLElement>();
const page = ref(1);
const zoom = ref(1);
const busy = ref(true);
const error = ref("");
const image = ref("");
const imageFull = ref(false);
const imageDims = ref("");
const text = ref("");
const rawText = ref("");
const wrapText = ref(true);
const find = ref("");
const notice = ref("");
const archiveEntries = shallowRef<ZipEntrySummary[]>([]);
const archiveTotalBytes = ref(0);
const archiveTruncated = ref(false);
const archiveQuery = ref("");
let task: PDFDocumentLoadingTask | undefined;
let render: RenderTask | undefined;
let drawId = 0;
let findId = 0;
let observer: ResizeObserver | undefined;
const cancel = new AbortController();
const stop = () => cancel.abort();
const fail = (message?: string) => {
  if (!cancel.signal.aborted) error.value = message || "预览失败，文件可能已变更或无法读取。请尝试下方下载线路。";
};

const languageLabel = computed(() => codeLanguageLabel(props.file.name));
const lineCount = computed(() => (rawText.value ? rawText.value.split(/\r?\n/).length : 0));
const filteredArchiveEntries = computed(() => {
  const needle = archiveQuery.value.trim().toLowerCase();
  return needle ? archiveEntries.value.filter((entry) => entry.name.toLowerCase().includes(needle)) : archiveEntries.value;
});
const archiveFileCount = computed(() => archiveEntries.value.filter((entry) => !entry.isDir).length);

function readableBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function onImageLoad(event: Event) {
  const img = event.target as HTMLImageElement | null;
  if (img && img.naturalWidth && img.naturalHeight) {
    imageDims.value = `${img.naturalWidth} × ${img.naturalHeight}`;
  }
}

async function draw() {
  if (!pdf.value || !canvas.value || !frame.value) return;
  const id = ++drawId;
  render?.cancel();
  try {
    const sheet = await pdf.value.getPage(page.value);
    if (id !== drawId || cancel.signal.aborted) return;
    const natural = sheet.getViewport({ scale: 1 });
    const width = Math.max(100, frame.value.clientWidth - 4) * zoom.value;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (width * width * natural.height / natural.width)));
    const viewport = sheet.getViewport({ scale: (width * ratio) / natural.width });
    const el = canvas.value;
    el.width = Math.round(viewport.width);
    el.height = Math.round(viewport.height);
    el.style.width = `${width}px`;
    render = sheet.render({ canvas: el, viewport });
    await render.promise;
    if (id === drawId) frame.value.scrollTop = 0;
  } catch { if (id === drawId) fail(); }
}
watch([page, zoom], draw);
async function search() {
  const query = find.value.trim().toLocaleLowerCase();
  const doc = pdf.value;
  if (!query || !doc) return;
  const request = ++findId;
  try {
    for (let i = 0; i < doc.numPages; i++) {
      const n = ((page.value + i) % doc.numPages) + 1;
      notice.value = `查找中：${n} / ${doc.numPages}`;
      const sheet = await doc.getPage(n);
      const content = await sheet.getTextContent();
      if (request !== findId || cancel.signal.aborted) return;
      if (content.items.map((item) => "str" in item ? item.str : "").join("").toLocaleLowerCase().includes(query)) {
        page.value = n;
        notice.value = `在第 ${n} 页找到「${find.value}」`;
        return;
      }
    }
    notice.value = "未找到文字，扫描件可能没有文本层。";
  } catch { if (!cancel.signal.aborted) notice.value = "无法读取文字层。"; }
}
async function share() {
  if (await copyLocation(props.file, kind === "pdf" ? page.value : 1)) notice.value = "已复制定位链接";
}
async function copyText() {
  try {
    await navigator.clipboard.writeText(rawText.value || text.value);
    notice.value = kind === "markdown" ? "已复制 Markdown 原文" : "已复制文本";
  } catch { notice.value = "请选中文字后复制。"; }
}
onMounted(async () => {
  props.signal.addEventListener("abort", stop, { once: true });
  if (props.signal.aborted) return;
  try {
    const cap = kind === "pdf" ? 100 * MiB : kind === "archive" ? 50 * MiB : kind === "image" ? 20 * MiB : 2 * MiB;
    if (props.file.size > cap) {
      error.value = `文件超过 ${cap / MiB} MiB 在线预览上限，请下载后查看。`;
      return;
    }
    const bytes = await readFileBytes(props.file, cancel.signal, cap);
    if (kind === "pdf") {
      const reader = await import("pdfjs-dist");
      if (cancel.signal.aborted) return;
      reader.GlobalWorkerOptions.workerSrc = "/assets/pdf.worker.min.js?v=19";
      task = reader.getDocument({ data: bytes, maxImageSize: 16_777_216 });
      pdf.value = await task.promise;
      if (cancel.signal.aborted) return;
      page.value = Math.max(1, Math.min(props.startPage, pdf.value.numPages));
      await nextTick();
      if (frame.value) {
        observer = new ResizeObserver(draw);
        observer.observe(frame.value);
      }
      await draw();
    } else if (kind === "image") {
      image.value = URL.createObjectURL(new Blob([bytes], { type: previewMimeType(props.file.name) }));
    } else if (kind === "archive") {
      const listed = await listZipEntries(bytes);
      if (cancel.signal.aborted) return;
      archiveEntries.value = listed.entries;
      archiveTotalBytes.value = listed.totalBytes;
      archiveTruncated.value = listed.truncated;
    } else {
      const raw = new TextDecoder().decode(bytes);
      rawText.value = raw;
      if (kind === "markdown") {
        const { default: MarkdownIt } = await import("markdown-it");
        const renderer = new MarkdownIt({ html: false, linkify: false });
        renderer.disable(["image", "link", "autolink"]);
        text.value = renderer.render(raw);
      } else text.value = raw;
    }
  } catch { fail(); } finally { busy.value = false; }
});
onBeforeUnmount(() => {
  props.signal.removeEventListener("abort", stop);
  stop();
  observer?.disconnect();
  render?.cancel();
  void task?.destroy();
  if (image.value) URL.revokeObjectURL(image.value);
});
</script>

<template>
  <section class="file-preview" aria-label="文件预览">
    <p v-if="error" role="alert" class="preview-alert">{{ error }}</p>
    <p v-else-if="busy" role="status" class="preview-status">正在读取文件…</p>
    <template v-if="pdf && !error">
      <div class="tools">
        <button type="button" :disabled="page <= 1" @click="page--">上一页</button>
        <span class="meta-pill">{{ page }} / {{ pdf.numPages }}</span>
        <button type="button" :disabled="page >= pdf.numPages" @click="page++">下一页</button>
        <button type="button" aria-label="缩小" :disabled="zoom <= .5" @click="zoom -= .25">−</button>
        <button type="button" @click="zoom = 1">适宽</button>
        <button type="button" aria-label="放大" :disabled="zoom >= 3" @click="zoom += .25">＋</button>
        <button type="button" @click="share">复制本页链接</button>
      </div>
      <form class="tools" @submit.prevent="search">
        <input v-model="find" aria-label="查找 PDF 文字" type="search" placeholder="查找 PDF 文字">
        <button type="submit">查找下一个</button>
      </form>
      <div ref="frame" class="preview-frame"><canvas ref="canvas" :aria-label="`第 ${page} 页`" /></div>
    </template>
    <template v-else-if="!busy && !error && kind === 'image'">
      <div class="tools">
        <span v-if="imageDims" class="meta-pill">{{ imageDims }}</span>
        <span class="meta-pill">{{ readableBytes(file.size) }}</span>
        <button type="button" @click="imageFull = !imageFull">{{ imageFull ? "适应窗口" : "原始尺寸" }}</button>
        <button type="button" @click="share">复制定位链接</button>
      </div>
      <div class="preview-frame image-frame">
        <img v-if="image" :src="image" :alt="file.name" :class="{ 'image-full': imageFull }" @load="onImageLoad" @error="() => fail()">
      </div>
    </template>
    <template v-else-if="!busy && !error && kind === 'archive'">
      <div class="tools">
        <span class="meta-pill">ZIP 压缩包 · {{ archiveFileCount }} 个文件</span>
        <span class="meta-pill">解压约 {{ readableBytes(archiveTotalBytes) }}</span>
        <button type="button" @click="share">复制定位链接</button>
      </div>
      <p class="archive-safety" role="note">
        <i class="pi pi-shield" aria-hidden="true" /> 仅展示压缩包目录与文件大小，不会在线解压或执行任何代码。
      </p>
      <div v-if="archiveEntries.length > 8" class="tools">
        <input v-model="archiveQuery" type="search" aria-label="筛选压缩包内文件" placeholder="按文件名或路径筛选压缩包内容">
      </div>
      <div class="preview-frame archive-frame">
        <ul v-if="filteredArchiveEntries.length" class="archive-list" aria-label="压缩包文件列表">
          <li v-for="entry in filteredArchiveEntries" :key="entry.name" :class="{ 'is-dir': entry.isDir }">
            <span class="archive-name">
              <i :class="entry.isDir ? 'pi pi-folder' : 'pi pi-file'" aria-hidden="true" />
              <span>{{ entry.name }}</span>
            </span>
            <span class="archive-size">{{ entry.isDir ? "目录" : readableBytes(entry.size) }}</span>
          </li>
        </ul>
        <p v-else class="archive-empty">{{ archiveEntries.length ? "没有匹配的压缩包条目。" : "压缩包内没有可展示的文件。" }}</p>
        <p v-if="archiveTruncated" class="archive-truncated">条目较多，仅展示前 2,000 项；请下载后在本地查看完整内容。</p>
      </div>
    </template>
    <template v-else-if="!busy && !error && kind === 'markdown'">
      <div class="tools">
        <span class="meta-pill">Markdown · 安全只读预览</span>
        <span class="meta-pill">{{ lineCount }} 行</span>
        <button type="button" @click="copyText">复制原文</button>
        <button type="button" @click="share">复制定位链接</button>
      </div>
      <div class="preview-frame">
        <article class="vp-doc preview-markdown" v-html="text" />
      </div>
    </template>
    <template v-else-if="!busy && !error">
      <div class="tools">
        <span class="meta-pill">{{ languageLabel }} · 只读预览</span>
        <span class="meta-pill">{{ lineCount }} 行 · {{ readableBytes(file.size) }}</span>
        <button type="button" @click="wrapText = !wrapText">{{ wrapText ? "取消换行" : "自动换行" }}</button>
        <button type="button" @click="copyText">复制文本</button>
        <button type="button" @click="share">复制定位链接</button>
      </div>
      <div class="preview-frame">
        <pre :class="{ 'no-wrap': !wrapText }">{{ text }}</pre>
      </div>
    </template>
    <p v-if="notice" role="status" class="preview-notice">{{ notice }}</p>
  </section>
</template>

<style scoped>
.file-preview { min-width:0; margin:12px 0; font-size:14px; }
.preview-alert { padding:12px 14px; border-radius:9px; border:1px solid var(--vp-c-danger-soft); background:var(--vp-c-danger-soft); color:var(--vp-c-danger-1); }
.preview-status, .preview-notice { color:var(--vp-c-text-2); margin:8px 0; }
.tools { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:8px 0; }
.tools input { flex:1; min-width:140px; min-height:44px; padding:8px 12px; border:1px solid var(--vp-c-divider); border-radius:8px; background:var(--vp-c-bg); color:var(--vp-c-text-1); font-size:14px; }
.meta-pill { display:inline-flex; align-items:center; min-height:32px; padding:2px 10px; border-radius:999px; background:var(--vp-c-bg-soft); border:1px solid var(--vp-c-divider); color:var(--vp-c-text-2); font-size:12.5px; font-variant-numeric:tabular-nums; }
button { padding:8px 12px; min-height:44px; border-radius:8px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-1); font-size:13.5px; cursor:pointer; }
button:hover:not(:disabled) { border-color:var(--vp-c-brand-1); color:var(--vp-c-brand-1); }
button:disabled { opacity:.45; cursor:not-allowed; }
.preview-frame { max-height:58dvh; min-width:0; overflow:auto; overscroll-behavior:contain; border:1px solid var(--vp-c-divider); border-radius:10px; background:var(--vp-c-bg-soft); }
.image-frame { padding:12px; background-image:linear-gradient(45deg, var(--vp-c-divider) 25%, transparent 25%), linear-gradient(-45deg, var(--vp-c-divider) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--vp-c-divider) 75%), linear-gradient(-45deg, transparent 75%, var(--vp-c-divider) 75%); background-size:16px 16px; background-position:0 0, 0 8px, 8px -8px, -8px 0; }
.preview-frame img { display:block; margin:auto; max-width:100%; height:auto; border-radius:6px; }
.preview-frame img.image-full { max-width:none; }
canvas { max-width:none; height:auto; display:block; margin:auto; }
pre { margin:0; padding:14px 16px; white-space:pre-wrap; overflow-wrap:anywhere; font-family:var(--vp-font-family-mono); font-size:13px; line-height:1.65; color:var(--vp-c-text-1); }
pre.no-wrap { white-space:pre; overflow-wrap:normal; }
.preview-markdown { padding:16px 20px; font-size:15px; line-height:1.7; }
.archive-safety { display:flex; align-items:center; gap:8px; margin:6px 0 8px; padding:8px 12px; border-radius:8px; background:var(--vp-c-bg-soft); color:var(--vp-c-text-2); font-size:13px; }
.archive-list { list-style:none; margin:0; padding:0; }
.archive-list li { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 14px; border-bottom:1px solid var(--vp-c-divider); font-size:13.5px; }
.archive-list li:last-child { border-bottom:0; }
.archive-list li.is-dir { font-weight:550; background:color-mix(in srgb, var(--vp-c-bg) 55%, transparent); }
.archive-name { display:inline-flex; align-items:center; gap:8px; min-width:0; overflow-wrap:anywhere; font-family:var(--vp-font-family-mono); font-size:12.5px; }
.archive-name i { color:var(--vp-c-text-2); flex-shrink:0; }
.archive-size { color:var(--vp-c-text-2); font-size:12.5px; white-space:nowrap; font-variant-numeric:tabular-nums; }
.archive-empty, .archive-truncated { padding:14px; margin:0; color:var(--vp-c-text-2); text-align:center; font-size:13.5px; }
</style>
