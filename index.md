---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<script setup lang="ts">
import { data as catalog } from "./.vitepress/theme/components/course-catalog.data.mjs";
import { data as updates } from "./.vitepress/theme/components/site-updates.data.mjs";

const count = (n: number) => n.toLocaleString("zh-CN");
const materialCount = catalog.courses.filter((course) => course.hasMaterial).length;
const topUpdates = updates.items.slice(0, 3);
const formatDate = (iso: string) => iso.slice(0, 10);
</script>

<main class="fw-home">
  <section class="intro">
    <div>
      <h1>薪火笔记社</h1>
      <p class="lead">按课号或教学计划，查找哈尔滨工业大学的课程笔记、往年试题与复习资料。</p>
      <form action="/courses/" role="search" class="hero-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input type="search" aria-label="搜索课程名称或代码" placeholder="输入课程名称、课号或拼音（如 22MA15023、线代）" />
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
        <a href="/courses/" class="action-plan" data-open-plan>按教学计划找课 <i class="pi pi-arrow-right" aria-hidden="true"></i></a>
        <a href="/lessons/">浏览全部资料</a>
        <a href="/contribute/">免 Git 贡献资料</a>
      </div>
    </div>
    <img src="/logo.png" width="248" height="248" alt="薪火笔记社标志" />
  </section>

  <dl class="home-stats" aria-label="课程与教学计划统计">
    <div><dt>收录课程</dt><dd>{{ count(catalog.courses.length) }}</dd></div>
    <div><dt>已有资料课程</dt><dd>{{ count(materialCount) }}</dd></div>
    <div><dt>教学计划</dt><dd>{{ count(catalog.plans.length) }}</dd></div>
  </dl>

  <section class="home-updates" aria-labelledby="home-updates-heading">
    <div class="section-head">
      <h2 id="home-updates-heading">近期更新</h2>
      <div class="section-head-links">
        <a href="/updates/">全部更新 <i class="pi pi-arrow-right" aria-hidden="true" /></a>
        <a href="/feed.xml" class="rss-pill"><i class="pi pi-rss" aria-hidden="true" /> RSS</a>
      </div>
    </div>
    <ul class="update-cards">
      <li v-for="item in topUpdates" :key="item.id">
        <a :href="item.href" class="update-card">
          <div class="update-meta">
            <span class="update-badge" :class="`kind-${item.kind}`">{{ item.badge }}</span>
            <time :datetime="item.date">{{ formatDate(item.date) }}</time>
          </div>
          <strong>{{ item.title }}</strong>
          <p>{{ item.summary }}</p>
        </a>
      </li>
    </ul>
  </section>

  <section class="home-links" aria-label="快捷入口">
    <a href="/contribute/">
      <strong>参与贡献（免本地 Git）</strong>
      <span>网页上传笔记与试卷，或提交教学安排与页面纠错。</span>
    </a>
    <a href="/help/">
      <strong>使用帮助与常见问题</strong>
      <span>了解两套计划区别、校园网访问说明与快速搜课技巧。</span>
    </a>
    <a href="/friends/">
      <strong>友站与校内开源项目</strong>
      <span>浏览更多哈尔滨工业大学同学维护的开放学习资料。</span>
    </a>
  </section>
</main>

<style scoped>
.fw-home { max-width: 1080px; margin: auto; padding: clamp(32px, 7vh, 80px) 24px 48px; }
.intro, .actions, .hero-search { display: flex; align-items: center; }
.intro { gap: 6%; justify-content: space-between; }
.intro > div { flex: 1; max-width: 640px; min-width: 0; }
h1 { margin: 0; font-size: clamp(34px, 5vw, 58px); font-weight: 750; line-height: 1.22; letter-spacing: -.03em; }
.lead { margin: 14px 0 24px; color: var(--vp-c-text-2); font-size: 17px; line-height: 1.65; }
.hero-search { border: 1px solid var(--vp-c-divider); border-radius: 14px; padding: 5px 5px 5px 16px; gap: 10px; background: var(--vp-c-bg-soft); transition: border-color 0.15s; }
.hero-search:focus-within { border-color: var(--vp-c-brand-1); }
.hero-search input { flex: 1; min-width: 0; width: 0; min-height: 44px; outline: none; font-size: 16px; background: transparent; color: var(--vp-c-text-1); }
.hero-search button { min-height: 44px; padding: 0 20px; border-radius: 10px; background: var(--vp-c-brand-3); color: #ffffff; font-size: 15px; font-weight: 600; white-space: nowrap; cursor: pointer; }
.hero-search button:hover { background: var(--vp-c-brand-2); }
.resume-bar { display: flex; align-items: stretch; gap: 6px; margin-top: 12px; }
.resume-bar[hidden] { display: none; }
.resume-open { flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 9px; min-height: 46px; padding: 8px 14px; border-radius: 11px; border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 42%, var(--vp-c-divider)); background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); font-size: 14.5px; font-weight: 600; text-align: left; cursor: pointer; }
.resume-open span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.resume-open:hover { border-color: var(--vp-c-brand-1); }
.resume-clear { min-width: 46px; min-height: 46px; border-radius: 11px; border: 1px solid var(--vp-c-divider); background: var(--vp-c-bg-soft); color: var(--vp-c-text-2); cursor: pointer; }
.resume-clear:hover { border-color: var(--vp-c-brand-1); color: var(--vp-c-brand-1); }
.actions { flex-wrap: wrap; gap: 10px 22px; margin-top: 18px; font-size: 15px; }
.actions a { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; color: var(--vp-c-text-2); text-decoration: none; }
.actions a:hover { color: var(--vp-c-brand-1); text-decoration: underline; text-underline-offset: 3px; }
.actions a.action-plan { color: var(--vp-c-brand-1); font-weight: 600; }
.actions i { font-size: 12px; }
.home-stats { display: grid; gap: 16px; margin: 44px 0 36px; padding: 24px 0; border-block: 1px solid var(--vp-c-divider); grid-template-columns: repeat(3, minmax(0, 1fr)); }
.home-stats dt { color: var(--vp-c-text-2); font-size: 14px; }
.home-stats dd { margin: 8px 0 0; font-size: 28px; font-weight: 650; font-variant-numeric: tabular-nums; }
.home-updates { margin-bottom: 32px; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.section-head h2 { margin: 0; font-size: 20px; font-weight: 650; }
.section-head-links { display: flex; align-items: center; gap: 12px; font-size: 14px; }
.section-head-links a { display: inline-flex; align-items: center; gap: 5px; min-height: 40px; color: var(--vp-c-brand-1); text-decoration: none; font-weight: 550; }
.section-head-links a:hover { text-decoration: underline; }
.rss-pill { padding: 0 10px; border-radius: 999px; border: 1px solid var(--vp-c-divider); background: var(--vp-c-bg-soft); }
.update-cards { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.update-card { display: grid; gap: 8px; height: 100%; padding: 18px; border-radius: 12px; border: 1px solid var(--vp-c-divider); background: var(--vp-c-bg-soft); color: var(--vp-c-text-1); text-decoration: none; transition: border-color 0.15s; }
.update-card:hover { border-color: var(--vp-c-brand-1); }
.update-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--vp-c-text-2); }
.update-badge { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.update-badge.kind-plan { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); }
.update-badge.kind-material { background: color-mix(in srgb, var(--vp-c-green-3, #10b981) 14%, transparent); color: var(--vp-c-green-1, #047857); }
.update-badge.kind-site { background: color-mix(in srgb, var(--vp-c-indigo-3, #6366f1) 14%, transparent); color: var(--vp-c-indigo-1, #4338ca); }
.update-card strong { font-size: 15.5px; line-height: 1.45; font-weight: 600; }
.update-card p { margin: 0; font-size: 13.5px; line-height: 1.6; color: var(--vp-c-text-2); }
.home-links { display: grid; gap: 14px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.home-links a { display: grid; gap: 6px; padding: 20px; border: 1px solid var(--vp-c-divider); background: var(--vp-c-bg-soft); border-radius: 12px; color: var(--vp-c-text-1); text-decoration: none; transition: border-color 0.15s; }
.home-links a:hover { border-color: var(--vp-c-brand-1); }
.home-links strong { font-size: 16px; font-weight: 650; }
.home-links span { color: var(--vp-c-text-2); font-size: 14px; line-height: 1.6; }
@media (max-width: 900px) {
  .update-cards, .home-links { grid-template-columns: 1fr; }
}
@media (max-width: 760px) {
  .intro img { display: none; }
  .fw-home { padding: 28px 16px 40px; }
  .home-stats { gap: 8px; margin: 28px 0 24px; padding: 18px 0; }
  .home-stats dt { font-size: 12.5px; }
  .home-stats dd { font-size: 22px; }
  .lead { font-size: 15.5px; }
  .hero-search button { padding: 0 14px; }
}
</style>
