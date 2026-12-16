---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<script setup lang="ts">
import { data as catalog } from "./.vitepress/theme/components/course-catalog.data.mjs";
const count = (n: number) => n.toLocaleString("zh-CN");
const materialCount = catalog.courses.filter((course) => course.hasMaterial).length;
</script>

<main class="fw-home">
  <section class="intro">
    <div>
      <h1>薪火笔记社</h1>
      <p>按课号或教学计划，查找哈工大的课程笔记与复习资料。</p>
      <form action="/courses/" role="search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input type="search" aria-label="搜索课程名称或代码" placeholder="课程名称、课号或拼音" />
        <button type="submit">查找课程</button>
      </form>
      <div class="resume-bar" data-home-resume hidden aria-label="继续上次浏览的教学计划">
        <button type="button" class="resume-open" data-home-resume-open>
          <i class="pi pi-history" aria-hidden="true" />
          <span data-home-resume-label>继续查看上次教学计划</span>
          <i class="pi pi-arrow-right" aria-hidden="true" />
        </button>
        <button type="button" class="resume-clear" data-home-resume-clear aria-label="清除上次计划记录" title="清除记录">
          <i class="pi pi-times" aria-hidden="true" />
        </button>
      </div>
      <div class="actions">
        <a href="/courses/" data-open-plan>按教学计划找课 <i class="pi pi-arrow-right" aria-hidden="true"></i></a>
        <a href="/lessons/">浏览全部资料</a>
      </div>
    </div>
    <img src="/logo.png" width="264" height="264" alt="" />
  </section>
  <dl aria-label="课程与教学计划统计">
    <div><dt>收录课程</dt><dd>{{ count(catalog.courses.length) }}</dd></div>
    <div><dt>已有资料的课程</dt><dd>{{ count(materialCount) }}</dd></div>
    <div><dt>教学计划</dt><dd>{{ count(catalog.plans.length) }}</dd></div>
  </dl>
  <section class="home-links">
    <a href="/courses/"><strong>贡献课程资料</strong><span>找到对应课号，进入详情提交资料线索。</span></a>
    <a href="/friends/"><strong>友站与其他资源</strong><span>浏览更多校内学习项目与资料。</span></a>
  </section>
</main>

<style scoped>
.fw-home { max-width:1040px; margin:auto; padding:clamp(36px,8vh,96px) 24px 54px; }
.intro, .actions, form { display:flex; align-items:center; }
.intro { gap:6%; justify-content:space-between; }
.intro > div { flex:1; max-width:600px; min-width:0; }
h1 { margin:0; font-size:clamp(34px,5vw,62px); font-weight:750; line-height:1.25; letter-spacing:-.03em; }
p { margin:14px 0 26px; color:var(--vp-c-text-2); font-size:17px; }
form { border:1px solid var(--vp-c-divider); border-radius:14px; padding:6px 6px 6px 16px; gap:12px; background:var(--vp-c-bg-soft); }
form:focus-within { border-color:var(--vp-c-brand-1); }
input { flex:1; min-width:0; width:0; min-height:44px; outline:none; font-size:16px; background:transparent; color:var(--vp-c-text-1); }
form button { min-height:44px; padding:0 18px; border-radius:10px; background:var(--vp-c-brand-3); color:#ffffff; font-size:15px; font-weight:600; white-space:nowrap; cursor:pointer; }
form button:hover { background:var(--vp-c-brand-2); }
.resume-bar { display:flex; align-items:stretch; gap:6px; margin-top:12px; }
.resume-bar[hidden] { display:none; }
.resume-open { flex:1; min-width:0; display:inline-flex; align-items:center; gap:9px; min-height:44px; padding:8px 14px; border-radius:11px; border:1px solid color-mix(in srgb, var(--vp-c-brand-1) 42%, var(--vp-c-divider)); background:var(--vp-c-brand-soft); color:var(--vp-c-brand-1); font-size:14.5px; font-weight:600; text-align:left; cursor:pointer; }
.resume-open span { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.resume-open:hover { border-color:var(--vp-c-brand-1); }
.resume-clear { min-width:44px; min-height:44px; border-radius:11px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-2); cursor:pointer; }
.resume-clear:hover { border-color:var(--vp-c-brand-1); color:var(--vp-c-brand-1); }
.actions { flex-wrap:wrap; gap:12px 24px; margin-top:20px; font-size:15px; }
.actions a:first-child { color:var(--vp-c-brand-1); font-weight:600; }
.actions i { font-size:12px; }
a:hover { text-decoration:underline; }
dl, .home-links { display:grid; gap:16px; }
dl { margin:52px 0 32px; padding:26px 0; border-block:1px solid var(--vp-c-divider); grid-template-columns:repeat(3,minmax(0,1fr)); }
dt, .home-links span { color:var(--vp-c-text-2); font-size:14px; }
dd { margin:10px 0 0; font-size:28px; font-weight:600; font-variant-numeric:tabular-nums; }
.home-links { grid-template-columns:repeat(2,minmax(0,1fr)); }
.home-links a { padding:22px; background:var(--vp-c-bg-soft); border-radius:12px; }
.home-links span { display:block; margin-top:6px; }
@media(max-width:760px){.intro img { display:none; } .fw-home { padding-inline:18px; } .home-links { grid-template-columns:1fr; } dl { gap:6px; margin-top:32px; } dt { font-size:12px; } dd { font-size:21px; } p { font-size:15px; } form button { padding:0 14px; } }
</style>
