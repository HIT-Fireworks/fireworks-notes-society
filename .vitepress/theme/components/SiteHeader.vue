<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { CourseCatalogCourse } from "../course-catalog";
import { loadCourseCatalog } from "../course-catalog-client";
import RelatedTitles from "./RelatedTitles.vue";
import type { CourseCatalogDirectory } from "../course-catalog-delivery";
import { detailHref, openCatalog } from "../course-location";

const links = [
  ["主页", "/"], ["课程中心", "/courses/"], ["全部资料", "/lessons/"], ["友站", "/friends/"],
];
const menu = ref(false);
const dark = ref(false);
const path = ref("");
const menuButton = ref<HTMLButtonElement>();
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
function toggleDark() {
  dark.value = document.documentElement.classList.toggle("dark");
  try { localStorage.setItem("vitepress-theme-appearance", dark.value ? "dark" : "light"); } catch { /* 本页仍可切换 */ }
}
function openSearch() {
  menu.value = false;
  lastFocus = document.activeElement as HTMLElement | null;
  modal.value?.showModal();
  field.value?.focus();
  field.value?.select();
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
    modal.value?.close();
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
function shortcuts(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented) return;
  if (e.key === "Escape" && menu.value) { menu.value = false; menuButton.value?.focus(); return; }
  if (modal.value?.open || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
  const typing = e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable="true"]');
  if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
    e.preventDefault(); openSearch();
  }
}
let desktopMedia: MediaQueryList | undefined;
function isCurrent(url: string) {
  const current = path.value.replace(/\/index\.html$/, "/").replace(/\/+$/, "") || "/";
  const target = url.replace(/\/+$/, "") || "/";
  return target === "/" ? current === "/" : current === target || current.startsWith(`${target}/`);
}
function closeMenuOnDesktop(event: MediaQueryListEvent) {
  if (event.matches) menu.value = false;
}
onMounted(() => {
  dark.value = document.documentElement.classList.contains("dark");
  path.value = location.pathname;
  document.addEventListener("keydown", shortcuts);
  if (typeof window.matchMedia === "function") {
    desktopMedia = window.matchMedia("(min-width: 821px)");
    desktopMedia.addEventListener?.("change", closeMenuOnDesktop);
  }
});
onUnmounted(() => {
  document.removeEventListener("keydown", shortcuts);
  desktopMedia?.removeEventListener?.("change", closeMenuOnDesktop);
});
</script>

<template>
  <header class="site-bar">
    <div class="site-inner">
      <a href="/" class="brand"><img src="/logo.png" alt="" width="32" height="32">薪火笔记社</a>
      <button class="quick-trigger" type="button" aria-label="搜索课程" aria-haspopup="dialog" @click="openSearch">
        <i class="pi pi-search" aria-hidden="true" /><span>搜索课程</span><kbd>Ctrl K</kbd>
      </button>
      <nav id="site-menu" aria-label="主导航" :class="{ expanded: menu }">
        <a v-for="[label, url] in links" :key="url" :href="url" :aria-current="isCurrent(url) ? 'page' : undefined" @click="menu = false">{{ label }}</a>
        <a href="https://github.com/HIT-Fireworks/fireworks-notes-society" target="_blank" rel="noopener noreferrer" aria-label="GitHub 项目" @click="menu = false"><i class="pi pi-github" aria-hidden="true" /><span>GitHub</span></a>
      </nav>
      <button class="theme-switch" type="button" role="switch" aria-label="深色模式" :aria-checked="dark" @click="toggleDark"><i :class="['pi', dark ? 'pi-sun' : 'pi-moon']" aria-hidden="true" /></button>
      <button ref="menuButton" class="menu-toggle" type="button" aria-label="导航菜单" aria-controls="site-menu" :aria-expanded="menu" @click="menu = !menu"><i :class="['pi', menu ? 'pi-times' : 'pi-bars']" aria-hidden="true" /></button>
    </div>
    <button v-if="menu" type="button" class="menu-backdrop" tabindex="-1" aria-label="关闭菜单" @click="menu = false" />
    <dialog ref="modal" class="quick-search" aria-label="全站课程搜索" @close="lastFocus?.focus()" @click.self="modal?.close()">
      <div class="quick-search-inner">
        <div class="quick-input"><i class="pi pi-search" aria-hidden="true" />
          <input ref="field" v-model="keyword" type="search" autocomplete="off" placeholder="输入课程名、课号或拼音" aria-label="全站搜索课程" role="combobox" aria-controls="quick-results" :aria-expanded="!!results.length" :aria-activedescendant="results.length ? `quick-result-${active}` : undefined" @keydown="choose">
          <button type="button" aria-label="关闭搜索" @click="modal?.close()"><i class="pi pi-times" aria-hidden="true" /></button>
        </div>
        <p v-if="problem" role="alert">{{ problem }} <button @click="search">重试</button></p>
        <p v-else-if="loading" role="status">正在查找课程…</p>
        <p v-else-if="!keyword.trim()">按课号、名称或拼音查找课程，使用上下键选择，回车打开。</p>
        <p v-else-if="!results.length" role="status">没有找到匹配的课程，请核对课号或名称。</p>
        <div id="quick-results" role="listbox" aria-label="匹配课程">
          <a v-for="(course, i) in results" :id="`quick-result-${i}`" :key="course.code" role="option" :aria-selected="active === i" :href="detailHref(course.code)" @mousemove="active = i">
            <span>{{ course.name }}<small>{{ course.code }}</small></span><small>{{ course.hasMaterial ? `${course.fileCount} 个文件` : '暂无资料' }}</small>
          </a>
        </div>
        <RelatedTitles v-if="directory && keyword.trim() && !loading && !problem && !results.length"
          :catalog="directory" :query="keyword" />
        <a class="quick-all" href="/courses/" @click.prevent="openCatalog(keyword.trim())">进入课程中心筛选 <i class="pi pi-arrow-right" aria-hidden="true" /></a>
      </div>
    </dialog>
  </header>
</template>

<style scoped>
.site-bar { position: fixed; inset: 0 0 auto; z-index: 40; background: var(--vp-c-bg); border-bottom: 1px solid var(--vp-c-divider); }
.site-inner, .brand, nav, .quick-trigger, .quick-input, .quick-search a { display:flex; align-items:center; }
.site-inner { max-width: 1440px; height: var(--vp-nav-height); margin: auto; padding: 0 28px; gap: 12px; }
.brand { font-size: 17px; font-weight: 650; gap: 9px; white-space: nowrap; }
.site-bar button { min-width: 44px; min-height: 44px; border-radius: 9px; cursor: pointer; }
.site-bar button:hover, nav a:hover { color: var(--vp-c-brand-1); }
.site-bar :focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 3px; }
.theme-switch, .menu-toggle { display: inline-flex; align-items: center; justify-content: center; }
.quick-trigger { gap: 10px; padding: 0 12px; margin: 0 auto 0 16px; background:var(--vp-c-bg-soft); border:1px solid var(--vp-c-divider); color:var(--vp-c-text-2); font-size: 14px; }
.quick-trigger:hover { border-color: var(--vp-c-brand-1); }
kbd { border:1px solid var(--vp-c-divider); border-radius:4px; font: 12px var(--vp-font-family-mono); padding: 2px 5px; }
nav { gap: 26px; font-weight:500; font-size:14px; }
nav a { min-height: 44px; display:inline-flex; align-items:center; white-space:nowrap; }
nav [aria-current=page] { color:var(--vp-c-brand-1); font-weight:600; }
nav span, .menu-toggle, .menu-backdrop { display:none; }
.quick-search { margin: max(8vh,24px) auto auto; padding:0; border:0; border-radius:16px; width:min(600px, calc(100% - 24px)); max-height:84dvh; background:var(--vp-c-bg); color:var(--vp-c-text-1); box-shadow:var(--vp-shadow-4); }
.quick-search::backdrop { background: rgb(12 15 25 / .52); }
.quick-search-inner { padding:16px; }
.quick-input { gap:10px; border: 1px solid var(--vp-c-divider); border-radius:10px; padding-left:14px; }
.quick-input:focus-within { border-color:var(--vp-c-brand-1); }
.quick-search .quick-input input { outline:none; flex:1; min-width:0; height:48px; font-size:16px; }
.quick-search p, .quick-all { font-size:14px; color:var(--vp-c-text-2); padding:18px 6px 4px; }
.quick-search .quick-all { gap: 8px; color:var(--vp-c-brand-1); }
#quick-results { max-height:52dvh; overflow:auto; margin-top:10px; }
#quick-results a { justify-content:space-between; gap:12px; padding:9px 12px; border-radius:8px; overflow-wrap:anywhere; }
#quick-results small { display:block; font-size:12px; color:var(--vp-c-text-2); white-space:nowrap; }
#quick-results [aria-selected=true] { background:var(--vp-c-bg-soft); color:var(--vp-c-brand-1); }
@media (max-width: 820px) {
  .site-inner { padding:0 12px; gap:2px; }
  .brand { margin-right:auto; font-size:16px; }
  .quick-trigger { margin:0; background:transparent; border-color:transparent; justify-content:center; color:inherit; }
  .quick-trigger span, kbd, nav { display:none; }
  .menu-toggle { display:inline-flex; }
  nav span { display:inline; }
  nav.expanded { display:grid; gap:0; padding:8px 20px 18px; position:absolute; inset:100% 0 auto; background:var(--vp-c-bg); border-bottom:1px solid var(--vp-c-divider); box-shadow:var(--vp-shadow-3); z-index:2; }
  nav a { display:flex; min-height:48px; padding:12px 0; border-top:1px solid var(--vp-c-divider); }
  nav a:first-child { border-top:0; }
  nav i { margin-right:8px; }
  .site-bar .menu-backdrop { display:block; position:fixed; inset:var(--vp-nav-height) 0 0; border-radius:0; background:rgb(0 0 0 / .35); z-index:1; }
}
</style>
