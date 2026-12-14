<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { copyLocation, MiB, previewKind, readFileBytes } from "../file-actions";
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
const text = ref("");
const find = ref("");
const notice = ref("");
let task: PDFDocumentLoadingTask | undefined;
let render: RenderTask | undefined;
let drawId = 0;
let findId = 0;
let observer: ResizeObserver | undefined;
const cancel = new AbortController();
const stop = () => cancel.abort();
const fail = () => { if (!cancel.signal.aborted) error.value = "预览失败，文件可能已变更或无法读取。请尝试下方下载线路。"; };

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
  if (await copyLocation(props.file, page.value)) notice.value = "已复制定位链接";
}
async function copyText() {
  try { await navigator.clipboard.writeText(text.value); notice.value = "已复制文本"; }
  catch { notice.value = "请选中文字后复制。"; }
}
onMounted(async () => {
  props.signal.addEventListener("abort", stop, { once: true });
  if (props.signal.aborted) return;
  try {
    const cap = kind === "pdf" ? 100 * MiB : kind === "image" ? 20 * MiB : 2 * MiB;
    if (props.file.size > cap) { error.value = `文件超过 ${cap / MiB} MiB 在线预览上限，请下载后查看。`; return; }
    const bytes = await readFileBytes(props.file, cancel.signal, cap);
    if (kind === "pdf") {
      const reader = await import("pdfjs-dist");
      if (cancel.signal.aborted) return;
      reader.GlobalWorkerOptions.workerSrc = "/assets/pdf.worker.min.mjs?v=18";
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
      image.value = URL.createObjectURL(new Blob([bytes]));
    } else {
      const raw = new TextDecoder().decode(bytes);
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
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="busy" role="status">正在读取文件…</p>
    <template v-if="pdf && !error">
      <div class="tools">
        <button :disabled="page <= 1" @click="page--">上一页</button>
        <span>{{ page }} / {{ pdf.numPages }}</span>
        <button :disabled="page >= pdf.numPages" @click="page++">下一页</button>
        <button aria-label="缩小" :disabled="zoom <= .5" @click="zoom -= .25">−</button>
        <button @click="zoom = 1">适宽</button>
        <button aria-label="放大" :disabled="zoom >= 3" @click="zoom += .25">＋</button>
        <button @click="share">复制本页链接</button>
      </div>
      <form class="tools" @submit.prevent="search">
        <input v-model="find" aria-label="查找 PDF 文字" type="search" placeholder="查找 PDF 文字">
        <button type="submit">查找下一个</button>
      </form>
      <div ref="frame" class="preview-frame"><canvas ref="canvas" :aria-label="`第 ${page} 页`" /></div>
    </template>
    <div v-else-if="!busy && !error" class="preview-frame">
      <img v-if="image" :src="image" :alt="file.name" @error="fail">
      <article v-else-if="kind === 'markdown'" class="vp-doc" v-html="text" />
      <template v-else><button @click="copyText">复制文本</button><pre>{{ text }}</pre></template>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
  </section>
</template>

<style scoped>
.file-preview { min-width:0; margin:12px 0; font-size:14px; }
.tools { display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin:6px 0; }
.tools input { flex:1; min-width:100px; padding:8px; border:1px solid var(--vp-c-divider); border-radius:8px; }
button { padding:8px 10px; min-height:40px; border-radius:8px; background:var(--vp-c-bg-soft); }
button:disabled { opacity:.5; }
.preview-frame { max-height:55dvh; min-width:0; overflow:auto; overscroll-behavior:contain; background:var(--vp-c-bg-soft); }
.preview-frame img { display:block; margin:auto; max-width:100%; }
canvas { max-width:none; height:auto; display:block; margin:auto; }
pre, article { padding:12px; white-space:pre-wrap; overflow-wrap:anywhere; }
</style>
