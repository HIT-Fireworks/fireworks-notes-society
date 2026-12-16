<script setup lang="ts">
import { nextTick, ref, shallowRef, watch } from "vue";
import type { CourseCatalogCourse } from "../course-catalog";
import { loadCourseCatalog } from "../course-catalog-client";
import type { CourseCatalogDirectory } from "../course-catalog-delivery";
import { detailHref, openCatalog } from "../course-location";
import RelatedTitles from "./RelatedTitles.vue";

const modal = ref<HTMLDialogElement>();
const field = ref<HTMLInputElement>();
const keyword = ref("");
const active = ref(0);
const loading = ref(false);
const problem = ref("");
const results = shallowRef<CourseCatalogCourse[]>([]);
const directory = shallowRef<CourseCatalogDirectory>();
let lastFocus: HTMLElement | null = null;
let request = 0;

watch(keyword, search);

function open() {
  lastFocus = document.activeElement as HTMLElement | null;
  if (modal.value && !modal.value.open) {
    if (typeof modal.value.showModal === "function") modal.value.showModal();
    else modal.value.setAttribute("open", "");
  }
  nextTick(() => {
    field.value?.focus();
    field.value?.select();
  });
}

function close() {
  if (!modal.value) return;
  if (typeof modal.value.close === "function") modal.value.close();
  else modal.value.removeAttribute("open");
}

function isOpen() {
  return Boolean(modal.value?.open || modal.value?.hasAttribute("open"));
}

async function search() {
  const query = keyword.value.trim();
  const id = ++request;
  active.value = 0;
  results.value = [];
  problem.value = "";
  loading.value = !!query;
  if (!query) return;
  try {
    const [catalog, engine] = await Promise.all([loadCourseCatalog(), import("../course-search")]);
    if (id !== request) return;
    directory.value = catalog;
    results.value = engine.searchCourses(catalog, query, { limit: 12 });
  } catch {
    if (id === request) problem.value = "目录暂时无法加载，请重试或打开课程中心。";
  } finally {
    if (id === request) loading.value = false;
  }
}

function choose(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return;
  // Chromium clears a nonempty search input before the dialog handles Escape.
  if (e.key === "Escape") {
    e.preventDefault();
    close();
    return;
  }
  const count = results.value.length;
  if (e.key === "Enter") {
    e.preventDefault();
    if (count) location.assign(detailHref(results.value[active.value].code));
    else if (!loading.value && keyword.value.trim()) openCatalog(keyword.value.trim());
  } else if (count && ["ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    active.value = (active.value + (e.key === "ArrowDown" ? 1 : -1) + count) % count;
    nextTick(() => document.getElementById(`quick-result-${active.value}`)?.scrollIntoView({ block: "nearest" }));
  }
}

defineExpose({ open, close, isOpen });
</script>

<template>
  <dialog
    ref="modal"
    class="fw-quick-search"
    aria-label="全站课程搜索"
    @close="lastFocus?.focus()"
    @click.self="close"
  >
    <div class="fw-quick-search-inner">
      <div class="fw-quick-input">
        <i class="pi pi-search" aria-hidden="true" />
        <input
          ref="field"
          v-model="keyword"
          type="search"
          autocomplete="off"
          placeholder="输入课程名、课号或拼音"
          aria-label="全站搜索课程"
          role="combobox"
          aria-controls="quick-results"
          :aria-expanded="!!results.length"
          :aria-activedescendant="results.length ? `quick-result-${active}` : undefined"
          @keydown="choose"
        />
        <button type="button" class="fw-quick-close" aria-label="关闭搜索" @click="close">
          <i class="pi pi-times" aria-hidden="true" />
        </button>
      </div>
      <p v-if="problem" role="alert">{{ problem }} <button type="button" @click="search">重试</button></p>
      <p v-else-if="loading" role="status">正在查找课程…</p>
      <p v-else-if="!keyword.trim()">按课号、名称或拼音查找课程，使用上下键选择，回车打开。</p>
      <p v-else-if="!results.length" role="status">没有找到匹配的课程，请核对课号或名称。</p>
      <div id="quick-results" role="listbox" aria-label="匹配课程">
        <a
          v-for="(course, i) in results"
          :id="`quick-result-${i}`"
          :key="course.code"
          role="option"
          :aria-selected="active === i"
          :href="detailHref(course.code)"
          @mousemove="active = i"
        >
          <span>{{ course.name }}<small>{{ course.code }}</small></span>
          <small>{{ course.hasMaterial ? `${course.fileCount} 个文件` : "暂无资料" }}</small>
        </a>
      </div>
      <RelatedTitles
        v-if="directory && keyword.trim() && !loading && !problem && !results.length"
        :catalog="directory"
        :query="keyword"
      />
      <a class="fw-quick-all" href="/courses/" @click.prevent="openCatalog(keyword.trim())">
        进入课程中心筛选 <i class="pi pi-arrow-right" aria-hidden="true" />
      </a>
    </div>
  </dialog>
</template>

<style scoped>
.fw-quick-search {
  margin: max(8vh, 24px) auto auto;
  padding: 0;
  border: 0;
  border-radius: 16px;
  width: min(600px, calc(100% - 24px));
  max-height: 84dvh;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  box-shadow: var(--vp-shadow-4);
}
.fw-quick-search::backdrop {
  background: rgb(12 15 25 / 0.52);
}
.fw-quick-search-inner {
  padding: 16px;
}
.fw-quick-input,
.fw-quick-search a {
  display: flex;
  align-items: center;
}
.fw-quick-input {
  gap: 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  padding-left: 14px;
}
.fw-quick-input:focus-within {
  border-color: var(--vp-c-brand-1);
}
.fw-quick-input input {
  outline: none;
  flex: 1;
  min-width: 0;
  height: 48px;
  font-size: 16px;
  background: transparent;
  color: var(--vp-c-text-1);
}
.fw-quick-close {
  min-width: 44px;
  min-height: 44px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.fw-quick-close:hover {
  color: var(--vp-c-brand-1);
}
.fw-quick-search p,
.fw-quick-all {
  font-size: 14px;
  color: var(--vp-c-text-2);
  padding: 18px 6px 4px;
}
.fw-quick-search .fw-quick-all {
  gap: 8px;
  color: var(--vp-c-brand-1);
}
#quick-results {
  max-height: 52dvh;
  overflow: auto;
  margin-top: 10px;
}
#quick-results a {
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  border-radius: 8px;
  overflow-wrap: anywhere;
}
#quick-results small {
  display: block;
  font-size: 12px;
  color: var(--vp-c-text-2);
  white-space: nowrap;
}
#quick-results [aria-selected="true"] {
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-brand-1);
}
</style>
