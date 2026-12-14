<script setup lang="ts">
import { ref, shallowRef, watch } from "vue";
import { detailHref } from "../course-location";
import type { CourseCatalogDirectory } from "../course-catalog-delivery";
import type { CourseCatalogCourse } from "../course-catalog";
import type { SearchOptions, SearchSuggestion } from "../search/search-engine";

const props = defineProps<{ catalog: CourseCatalogDirectory; query: string; options?: SearchOptions }>();
const emit = defineEmits<{ ready: [] }>();
const items = shallowRef<SearchSuggestion<CourseCatalogCourse>[]>([]);
const unavailable = ref(false);
const retry = ref(0);
watch([() => props.catalog, () => props.query, () => props.options, retry], async (_, __, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  items.value = [];
  unavailable.value = false;
  if (!props.query.trim() || !props.catalog.materialTitleFile) return;
  try {
    const { suggestRelated } = await import("../course-search");
    if (!current) return;
    const hits = await suggestRelated(props.catalog, props.query, props.options);
    if (current) items.value = hits;
  } catch {
    if (current) unavailable.value = true;
  } finally {
    if (current) emit("ready");
  }
}, { immediate: true });
</script>

<template>
  <section v-if="items.length" class="title-clues" aria-label="关联资料标题线索">
    <h3>关联资料标题线索</h3>
    <p>以下是公开资料标题的弱关联，不代表课程同义。共仓资料不表示适用于该课。</p>
    <a v-for="hit in items" :key="hit.course.code" class="title-clue" :href="detailHref(hit.course.code)">
      <strong>{{ hit.course.name }} · {{ hit.course.code }}</strong>
      <span>{{ hit.evidence.title }}</span>
      <small :title="hit.evidence.source">来源：GitHub · HIT-Fireworks/{{ hit.course.repoId }} · 公开资料目录</small>
    </a>
  </section>
  <p v-else-if="unavailable" role="status">关联资料标题暂时无法加载。<button type="button" @click="retry++">重试</button></p>
</template>

<style scoped>
.title-clues { padding:18px; border-radius:12px; background:var(--vp-c-bg-soft); text-align:left; font-size:14px; }
h3 { margin:0; font-size:16px; font-weight:600; }
p { margin:6px 0 12px; color:var(--vp-c-text-2); font-size:13px; }
.title-clue { display:grid; gap:3px; padding:12px 0; border-top:1px solid var(--vp-c-divider); color:var(--vp-c-text-1); overflow-wrap:anywhere; }
.title-clue:hover strong, button { color:var(--vp-c-brand-1); }
.title-clue small { font-size:12px; color:var(--vp-c-text-2); }
</style>
