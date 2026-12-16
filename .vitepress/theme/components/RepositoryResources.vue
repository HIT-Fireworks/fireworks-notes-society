<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import Button from "primevue/button";
import Column from "primevue/column";
import TreeTable from "primevue/treetable";
import Dialog from "primevue/dialog";
import Toast from "primevue/toast";
import { useToast } from "primevue/usetoast";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import InputText from "primevue/inputtext";
import Tag from "primevue/tag";
import type { CourseDetailFile } from "../course-catalog";
import { checkCampusDownload, observeCampusNetwork } from "../campus-download-check";
import { probeRepositoryCdn, repositoryCdnUrl, repositoryPath, type RepositoryCdn, type RepositoryCdnCacheStatus } from "../repository-resource-links";
import { copyLocation, fileKey, previewKind } from "../file-actions";
import BatchDownload from "./BatchDownload.vue";
import { refreshResourceRepository, type CachedResourceSnapshot } from "../resource-tree-refresh";

type ResourceFile = CourseDetailFile & { repoName?: string };
const FilePreview = defineAsyncComponent(() => import("./FilePreview.vue"));

const props = defineProps<{ files: ResourceFile[]; repoId?: string; builtCommit?: string; builtTreeSha?: string }>();
const displayFiles = shallowRef<ResourceFile[]>(props.files);
const snapshotCache = (globalThis as typeof globalThis & { __fireworksResourceSnapshots?: Map<string, CachedResourceSnapshot> }).__fireworksResourceSnapshots ??= new Map<string, CachedResourceSnapshot>();
const toast = useToast();
const preview = ref(false);
const previewPage = ref(1);
const previewSignal = shallowRef<AbortSignal>();
const locationNotice = ref("");
const selected = shallowRef(new Set<string>());
const selectedFiles = computed(() => displayFiles.value.filter((file) => selected.value.has(fileKey(file))));
const multiple = computed(() => new Set(displayFiles.value.map((file) => file.repoId)).size > 1);
function updateSelection(files: ResourceFile[], checked: boolean) {
  const next = new Set(selected.value);
  for (const file of files) {
    if (checked) next.add(fileKey(file));
    else next.delete(fileKey(file));
  }
  selected.value = next;
}
function selectionState(files: ResourceFile[]) {
  const count = files.reduce((n, file) => n + Number(selected.value.has(fileKey(file))), 0);
  return { checked: count > 0 && count === files.length, indeterminate: count > 0 && count < files.length };
}
async function copyFileLink(file: ResourceFile) {
  if (await copyLocation(file)) toast.add({ severity: "success", summary: "已复制资料定位链接", life: 2500 });
}
const query = ref("");
const selectedFile = ref<ResourceFile>();
const downloadDialogVisible = ref(false);
const downloadState = ref<"checking" | "blocked" | "ready" | "stale">("checking");
const cacheStatus = ref<Record<RepositoryCdn, RepositoryCdnCacheStatus>>({ edgeone: "unavailable", esa: "unavailable" });
const cdnSources: Array<{ id: RepositoryCdn; name: string; description: string }> = [
  { id: "edgeone", name: "EdgeOne CDN", description: "EdgeOne 边缘缓存线路。" },
  { id: "esa", name: "ESA CDN", description: "ESA 边缘缓存备用线路。" },
];

const filteredFiles = computed(() => {
  const needle = query.value.trim().toLowerCase();
  return needle ? displayFiles.value.filter((file) => `${file.name} ${file.path} ${file.repoName ?? ""}`.toLowerCase().includes(needle)) : displayFiles.value;
});

interface ResourceTreeNode { key: string; data: { name: string; path: string; size: number; file?: ResourceFile }; files: ResourceFile[]; children?: ResourceTreeNode[]; leaf?: boolean }
const expandedKeys = ref<Record<string, boolean>>({});
const fileTree = computed<ResourceTreeNode[]>(() => {
  const roots: ResourceTreeNode[] = [];
  const folders = new Map<string, ResourceTreeNode>();
  for (const file of filteredFiles.value) {
    let children = roots;
    const parts = file.path.split("/");
    if (multiple.value) parts.unshift(file.repoId);
    let current = "";
    for (const [index, name] of parts.slice(0, -1).entries()) {
      current = current ? `${current}/${name}` : name;
      const key = `folder:${current}`;
      let folder = folders.get(key);
      if (!folder) { folder = { key, data: { name, path: current, size: 0 }, files: [], children: [] }; folders.set(key, folder); children.push(folder); }
      folder.files.push(file);
      folder.data.size += file.size;
      children = folder.children!;
    }
    children.push({ key: `file:${fileKey(file)}`, data: { name: file.name, path: file.path, size: file.size, file }, files: [file], leaf: true });
  }
  const sort = (nodes: ResourceTreeNode[]) => { nodes.sort((a, b) => Number(!b.leaf) - Number(!a.leaf) || a.data.name.localeCompare(b.data.name, "zh-CN")); for (const node of nodes) if (node.children) sort(node.children); };
  sort(roots);
  return roots;
});
function folderKeys(nodes: ResourceTreeNode[], result: Record<string, boolean> = {}) { for (const node of nodes) { if (!node.children) continue; result[node.key] = true; folderKeys(node.children, result); } return result; }
watch(displayFiles, () => { expandedKeys.value = displayFiles.value.length <= 24 ? folderKeys(fileTree.value) : {}; }, { immediate: true });
watch(fileTree, (tree) => { if (query.value.trim()) expandedKeys.value = folderKeys(tree); });
function toggleFolder(node: ResourceTreeNode) { expandedKeys.value = { ...expandedKeys.value, [node.key]: !expandedKeys.value[node.key] }; }

async function refreshRepositorySnapshot(): Promise<void> {
  const versions = new Map<string, { commit: string; treeSha: string }>();
  if (props.repoId && props.builtCommit && props.builtTreeSha) versions.set(props.repoId, { commit: props.builtCommit, treeSha: props.builtTreeSha });
  for (const file of displayFiles.value) if (!versions.has(file.repoId)) versions.set(file.repoId, { commit: file.commit, treeSha: file.treeSha });
  let changed = false;
  let stale = false;
  for (const [repoId, built] of versions) {
    const initial = displayFiles.value.filter((file) => file.repoId === repoId);
    try {
      const result = await refreshResourceRepository({ repoId, builtCommit: built.commit, builtTreeSha: built.treeSha, initialFiles: initial, cache: snapshotCache });
      if (!result.changed) continue;
      displayFiles.value = [...displayFiles.value.filter((file) => file.repoId !== repoId), ...result.files];
      changed = true;
    } catch { stale = true; }
  }
  if (changed) toast.add({ severity: "success", summary: "资料已更新", detail: "已加载资料仓库的最新目录。", life: 3500 });
  if (stale) toast.add({ severity: "warn", summary: "资料版本检查失败", detail: "部分资料仍显示构建版本目录。", life: 4500 });
}
let activeRequest: AbortController | undefined;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
let approvedUntil = 0;
let stopObservingNetwork: (() => void) | undefined;

function discardApproval() {
  activeRequest?.abort();
  activeRequest = undefined;
  clearTimeout(expiryTimer);
  approvedUntil = 0;
  downloadState.value = "stale";
  previewSignal.value = undefined;
}

function locateFile() {
  const target = new URLSearchParams(location.hash.slice(1));
  const path = target.get("file");
  if (!path || !target.has("repo")) return;
  const file = displayFiles.value.find((item) => item.repoId === target.get("repo") && item.path === path);
  if (!file || file.commit !== target.get("ref")) {
    locationNotice.value = "文件已移动或版本已变化，请在当前目录重新查找。";
    return;
  }
  locationNotice.value = "";
  query.value = file.path;
  const page = Number(target.get("page"));
  void openDownload(file, !!previewKind(file.name), Number.isSafeInteger(page) && page > 0 ? page : 1);
}
watch(displayFiles, () => {
  selected.value = new Set(selectedFiles.value.map(fileKey));
  const file = selectedFile.value;
  if (file && !displayFiles.value.some((item) => fileKey(item) === fileKey(file))) {
    downloadDialogVisible.value = false;
    locationNotice.value = "文件版本已更新，请重新选择。";
  }
});
onMounted(() => {
  stopObservingNetwork = observeCampusNetwork(discardApproval);
  locateFile();
  window.addEventListener("hashchange", locateFile);
  onBeforeUnmount(() => window.removeEventListener("hashchange", locateFile));
  void refreshRepositorySnapshot();
});
watch(downloadDialogVisible, (visible) => { if (!visible) discardApproval(); }, { flush: "sync" });
onBeforeUnmount(() => { stopObservingNetwork?.(); discardApproval(); });

function cacheTag(status: RepositoryCdnCacheStatus) { if (status === "hit") return { label: "缓存命中", severity: "success" as const }; if (status === "checking") return { label: "检测中", severity: "warn" as const }; if (status === "miss") return { label: "未命中", severity: "secondary" as const }; return { label: "探测失败", severity: "danger" as const }; }

async function openDownload(file: ResourceFile, showPreview = false, page = 1) {
  discardApproval();
  selectedFile.value = file;
  preview.value = showPreview;
  previewPage.value = page;
  downloadState.value = "checking";
  downloadDialogVisible.value = true;
  const request = new AbortController();
  activeRequest = request;
  const validUntil = await checkCampusDownload(request.signal).catch(() => 0);
  if (activeRequest !== request) return;
  const remaining = validUntil - Date.now();
  if (!(remaining > 0)) {
    downloadState.value = "blocked";
    return;
  }
  approvedUntil = validUntil;
  expiryTimer = setTimeout(discardApproval, remaining);
  cacheStatus.value = { edgeone: "checking", esa: "checking" };
  downloadState.value = "ready";
  previewSignal.value = request.signal;
  const probes = new AbortController();
  request.signal.addEventListener("abort", () => probes.abort(), { once: true });
  const timeout = setTimeout(() => probes.abort(), 8000);
  try {
    await Promise.all(cdnSources.map(async ({ id }) => {
      const status = await probeRepositoryCdn(file, id, probes.signal);
      if (activeRequest === request) cacheStatus.value[id] = status;
    }));
  } finally {
    clearTimeout(timeout);
  }
}

function retryDownload() {
  if (selectedFile.value) void openDownload(selectedFile.value, preview.value, previewPage.value);
}

function downloadOriginal(event: MouseEvent) {
  guardLink(event);
  if (event.defaultPrevented || !selectedFile.value) return;
  window.open(`${repositoryPath(selectedFile.value)}&direct=1`, "_blank", "noopener,noreferrer");
}
function guardLink(event: MouseEvent) {
  // Background tabs may resume before their expiry timer has run.
  if (downloadState.value === "ready" && Date.now() < approvedUntil) return;
  event.preventDefault();
  retryDownload();
}
function readableBytes(bytes: number) { if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`; if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(2)} MB`; if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KB`; return `${bytes} B`; }
function fileIconClass(name: string) {
  const kind = previewKind(name);
  if (kind === "pdf") return "pi pi-file-pdf";
  if (kind === "image") return "pi pi-image";
  if (kind === "archive") return "pi pi-box";
  if (kind === "markdown" || kind === "text") return "pi pi-file-edit";
  return "pi pi-file";
}
</script>

<template>
  <div class="repository-resources">
    <Toast position="top-right" />
    <div class="resource-toolbar">
      <IconField class="resource-search"><InputIcon class="pi pi-search" /><InputText v-model="query" placeholder="搜索文件名或路径" aria-label="搜索资料" /></IconField>
      <span class="file-summary" role="status">{{ query.trim() ? `${filteredFiles.length} / ${displayFiles.length} 个文件` : `${displayFiles.length} 个文件` }}</span>
    </div>
    <p v-if="locationNotice" role="status">{{ locationNotice }}</p>
    <label v-if="filteredFiles.length" class="select-visible">
      <input type="checkbox" v-bind="selectionState(filteredFiles)" @change="updateSelection(filteredFiles, ($event.target as HTMLInputElement).checked)">
      全选当前结果
    </label>
    <BatchDownload :files="selectedFiles" @remove="updateSelection($event, false)" @download="openDownload($event)" />
    <TreeTable v-if="fileTree.length" v-model:expanded-keys="expandedKeys" :value="fileTree" class="resource-tree" size="small" aria-label="资料文件">
      <Column field="name" header="文件名">
        <template #body="{ node }">
          <div class="file-row">
            <input type="checkbox" :aria-label="`选择${node.children ? '目录' : '文件'}：${node.data.path}`" v-bind="selectionState(node.files)" @change="updateSelection(node.files, ($event.target as HTMLInputElement).checked)">
            <button v-if="node.children" type="button" class="entry-name entry-folder" :aria-expanded="!!expandedKeys[node.key]" :title="node.data.path" @click="toggleFolder(node)">
              <i :class="expandedKeys[node.key] ? 'pi pi-folder-open' : 'pi pi-folder'" aria-hidden="true" />
              <span class="entry-text">{{ node.data.name }}<small class="mobile-file-size">{{ readableBytes(node.data.size) }}</small></span>
            </button>
            <button v-else type="button" class="entry-name" :title="node.data.path" @click="openDownload(node.data.file)">
              <i :class="['file-type-icon', fileIconClass(node.data.name)]" aria-hidden="true" />
              <span class="entry-text">{{ node.data.name }}<small class="mobile-file-size">{{ readableBytes(node.data.size) }}</small></span>
            </button>
          </div>
        </template>
      </Column>
      <Column field="size" header="大小"><template #body="{ node }">{{ readableBytes(node.data.size) }}</template></Column>
      <Column header="操作">
        <template #body="{ node }">
          <div v-if="node.leaf" class="file-actions">
            <button v-if="previewKind(node.data.name)" type="button" aria-label="预览资料" title="预览资料" @click="openDownload(node.data.file, true)"><i class="pi pi-eye" /></button>
            <button type="button" aria-label="下载资料" title="下载资料" @click="openDownload(node.data.file)"><i class="pi pi-download" /></button>
            <button type="button" aria-label="复制定位链接" title="复制定位链接" @click="copyFileLink(node.data.file)"><i class="pi pi-link" /></button>
          </div>
        </template>
      </Column>
    </TreeTable>
    <p v-else class="materials-empty">{{ query.trim() ? '没有匹配的文件，请调整搜索条件。' : '暂无资料，当前资料仓库还没有可展示的文件。' }}</p>
    <Dialog v-model:visible="downloadDialogVisible" modal :header="preview ? '预览资料' : '下载资料'" :style="{ width: preview ? 'min(930px, calc(100vw - 16px))' : 'min(560px, calc(100vw - 32px))' }">
      <div v-if="selectedFile" class="dialog-file-bar">
        <p class="file-caption">{{ selectedFile.name }}<small class="file-caption-size"> · {{ readableBytes(selectedFile.size) }}</small></p>
        <div class="dialog-quick-actions">
          <button v-if="!preview && previewKind(selectedFile.name) && downloadState === 'ready'" type="button" class="dialog-chip" @click="preview = true">
            <i class="pi pi-eye" aria-hidden="true" /> 在线预览
          </button>
          <button type="button" class="dialog-chip" @click="copyFileLink(selectedFile)">
            <i class="pi pi-link" aria-hidden="true" /> 复制定位链接
          </button>
        </div>
      </div>
      <p v-if="downloadState === 'checking'" role="status">正在检查当前连接是否可访问校园网资源…</p>
      <div v-else-if="downloadState === 'ready' && selectedFile" class="download-options">
        <FilePreview v-if="preview && previewSignal" :key="fileKey(selectedFile)" :file="selectedFile" :start-page="previewPage" :signal="previewSignal" />
        <a v-for="source in cdnSources" :key="source.id" :href="repositoryCdnUrl(selectedFile, source.id)" target="_blank" rel="noopener noreferrer" class="download-option" @click="guardLink" @auxclick="guardLink" @contextmenu="guardLink">
          <span><strong>{{ source.name }}</strong><small>{{ source.description }}</small></span>
          <Tag :value="cacheTag(cacheStatus[source.id]).label" :severity="cacheTag(cacheStatus[source.id]).severity" />
        </a>
        <button type="button" class="original-download" @click="downloadOriginal">下载原文件</button>
      </div>
      <div v-else>
        <p role="status">{{ downloadState === "blocked" ? "未能确认当前连接可访问校园网资源，请连接校园网或能访问校内资源的校园 VPN 后重试。" : "连接已更改或校验已过期，请重新检查。" }}</p>
        <Button label="重试" @click="retryDownload" />
      </div>
    </Dialog>
  </div>
</template>

<style scoped>
.repository-resources { min-width: 0; }
.resource-toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.75rem; margin-bottom:1rem; }
.resource-search { flex:1 1 14rem; max-width:22rem; min-width:0; }
.resource-search :deep(input) { width:100%; }
.file-summary { color:var(--vp-c-text-2); font-size:13px; }
.entry-name { display:inline-flex; align-items:center; gap:.5rem; min-width:0; max-width:100%; padding:0; border:0; background:transparent; color:inherit; text-align:left; cursor:pointer; }
.entry-folder { font-weight:500; }
.entry-text { min-width:0; overflow-wrap:anywhere; }
.mobile-file-size { display:none; margin-left:.5rem; color:var(--vp-c-text-2); font-size:12px; }
.download-options { display:grid; gap:.5rem; }
.download-option { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:.75rem; border:1px solid var(--vp-c-divider); border-radius:8px; text-decoration:none; color:inherit; }
.download-option:hover { border-color:var(--vp-c-brand-1); }
.download-option span { display:grid; gap:.25rem; min-width:0; }
.download-option small { color:var(--vp-c-text-2); }
.dialog-file-bar { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px; }
.file-caption { overflow-wrap:anywhere; font-size:14.5px; font-weight:550; margin:0; flex:1 1 14rem; }
.file-caption-size { color:var(--vp-c-text-2); font-weight:400; font-variant-numeric:tabular-nums; }
.dialog-quick-actions { display:flex; gap:6px; flex-wrap:wrap; }
.dialog-chip { display:inline-flex; align-items:center; gap:6px; min-height:40px; padding:0 12px; border:1px solid var(--vp-c-divider); border-radius:8px; background:var(--vp-c-bg-soft); color:var(--vp-c-brand-1); font-size:13px; cursor:pointer; }
.dialog-chip:hover { border-color:var(--vp-c-brand-1); }
.original-download { min-height:44px; padding:10px 14px; border-radius:8px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-brand-1); font-weight:550; cursor:pointer; }
.original-download:hover { border-color:var(--vp-c-brand-1); }
.select-visible, .file-row, .file-actions { display:flex; gap:10px; align-items:center; }
.select-visible { width:fit-content; font-size:14px; min-height:44px; cursor:pointer; }
.file-row input, .select-visible input { width:18px; height:18px; flex-shrink:0; accent-color:var(--vp-c-brand-1); }
.file-actions { gap:0; justify-content:flex-end; }
.file-actions button { width:44px; height:44px; color:var(--vp-c-brand-1); border-radius:8px; }
.file-actions button:hover { background:var(--vp-c-bg-soft); }
.resource-tree :deep(table) { table-layout:fixed; width:100%; }
.resource-tree :deep(th:nth-child(2)), .resource-tree :deep(td:nth-child(2)) { width:110px; white-space:nowrap; font-variant-numeric:tabular-nums; }
.resource-tree :deep(th:last-child), .resource-tree :deep(td:last-child) { width:160px; }
.entry-name { min-height:44px; flex:1; }
.file-row:has(.file-type-icon) { padding-left:16px; }
@media (max-width:640px) {
  .resource-tree :deep(th:nth-child(2)), .resource-tree :deep(td:nth-child(2)) { display:none; }
  .resource-tree :deep(th:last-child), .resource-tree :deep(td:last-child) { width:136px; padding-inline:0; }
  .resource-tree :deep(td:first-child) { padding-inline:2px; }
  .file-row { gap:6px; }
  .file-row:has(.file-type-icon) { padding-left:0; }
  .entry-name .file-type-icon { display:none; }
  .mobile-file-size { display:block; margin:4px 0 0; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .download-option { padding:12px; gap:6px; flex-wrap:wrap; }
  .dialog-chip { min-height:44px; }
}
</style>
