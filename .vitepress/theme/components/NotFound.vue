<script setup lang="ts">
import { feedbackHref } from "../course-location";
</script>

<template>
  <main id="missing-page">
    <span>404</span>
    <h1>没有找到这个页面</h1>
    <p>链接可能已变更，或课程尚未收录。请核对课号，也可以按课程名称查找。</p>
    <form action="/courses/" method="get" role="search">
      <input type="search" aria-label="查找课程" placeholder="输入课号或课程名称" maxlength="100">
      <button type="submit">搜索课程</button>
    </form>
    <a href="/courses/">课程中心</a> · <a href="/">返回首页</a> · <a id="report-missing" :href="feedbackHref()">报告缺课或失效链接</a>
  </main>
</template>

<style scoped>
#missing-page { margin:auto; max-width:580px; padding: 12vh 20px; text-align:center; }
#missing-page span { font-size:54px; font-weight:700; color:var(--vp-c-brand-1); }
#missing-page h1 { margin:24px 0 12px; font-size:26px; font-weight:600; }
p { color:var(--vp-c-text-2); }
form { display:flex; margin:28px 0; gap:8px; }
input { flex:1; min-width:0; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); }
input, button { border-radius:10px; padding:12px; }
button { color:white; background:var(--vp-c-brand-1); }
a { font-size:14px; color:var(--vp-c-brand-1); }
</style>
