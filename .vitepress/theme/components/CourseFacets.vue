<script setup lang="ts">
import type { Facets } from "../course-filters";
const model = defineModel<Facets>({ required: true });
defineProps<{
  choices: { nature: string[]; assessment: string[]; credit: string[] };
  colleges?: string[];
}>();
</script>

<template>
  <label v-if="colleges">
    <span>开课学院</span>
    <select v-model="model.offering" aria-label="计划开课学院">
      <option value="">全部开课学院</option>
      <option v-for="college in colleges" :key="college">{{ college }}</option>
    </select>
  </label>
  <label>
    <span>必选类型</span>
    <select v-model="model.nature" aria-label="必选类型">
      <option value="">全部类型</option>
      <option v-for="value in choices.nature" :key="value">{{ value }}</option>
    </select>
  </label>
  <label>
    <span>考核方式</span>
    <select v-model="model.assessment" aria-label="考核方式">
      <option value="">全部考核</option>
      <option v-for="value in choices.assessment" :key="value">{{ value }}</option>
    </select>
  </label>
  <label>
    <span>学分</span>
    <select v-model="model.credit" aria-label="学分">
      <option value="">全部学分</option>
      <option v-for="value in choices.credit" :key="value" :value="value">{{ value }} 学分</option>
    </select>
  </label>
  <label>
    <span>排序</span>
    <select v-model="model.order" aria-label="排序">
      <option value="relevance">默认排序</option>
      <option value="name">课程名称</option>
      <option value="credit-desc">学分从高到低</option>
      <option value="credit-asc">学分从低到高</option>
    </select>
  </label>
</template>

<style scoped>
label { display:block; min-width:0; }
label span { display:block; font-size:12px; color:var(--vp-c-text-2); margin-bottom:4px; }
select { width:100%; max-width:100%; height:44px; border:1px solid var(--vp-c-divider); padding:0 10px; border-radius:6px; background:var(--vp-c-bg); color:var(--vp-c-text-1); font-size:15px; appearance:auto; }
</style>
