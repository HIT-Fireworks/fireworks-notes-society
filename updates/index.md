---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<script setup lang="ts">
import { data as updates } from "../.vitepress/theme/components/site-updates.data.mjs";
const fmt = (n: number) => n.toLocaleString("zh-CN");
const formatDate = (iso: string) => iso.slice(0, 10);
</script>

<main class="fw-page">
  <header class="fw-page-hero">
    <span class="fw-page-eyebrow">实时构建快照 · 同仓去重聚合</span>
    <h1>近期更新与变更记录</h1>
    <p>汇总最新教学计划修订、资料仓库快照更新与站点功能改进。同一资料仓在单次快照中只展示一条聚合记录，方便快速追踪与订阅。</p>
    <div class="rss-bar">
      <a href="/feed.xml" class="fw-btn fw-btn-primary">
        <i class="pi pi-rss" aria-hidden="true" /> 订阅 RSS（/feed.xml）
      </a>
      <button type="button" class="fw-btn" data-copy-rss>
        <i class="pi pi-copy" aria-hidden="true" /> 复制 RSS 订阅地址
      </button>
      <a href="/updates/rss.xml" class="rss-alt">备用地址 /updates/rss.xml</a>
    </div>
  </header>
  <section class="snapshot-meta" aria-label="当前构建快照元数据">
    <div><span>最近同步日期</span><strong>{{ formatDate(updates.generatedAt) }}</strong></div>
    <div><span>注册表代次</span><strong>第 {{ updates.registry.generation }} 代 · <code>{{ updates.registry.commit.slice(0, 7) || 'main' }}</code></strong></div>
    <div><span>目录规模</span><strong>{{ fmt(updates.stats.courseCount) }} 课 · {{ fmt(updates.stats.planCount) }} 计划</strong></div>
    <div><span>活跃资料仓</span><strong>{{ fmt(updates.stats.activeRepositoryCount) }} 仓 · {{ fmt(updates.stats.fileCount) }} 份文件</strong></div>
  </section>
  <section class="fw-section" aria-label="更新列表">
    <div class="updates-toolbar">
      <div class="filter-pills" role="group" aria-label="按更新类型筛选" data-updates-filter>
        <button type="button" data-filter-kind="all" aria-pressed="true">全部（{{ updates.items.length }}）</button>
        <button type="button" data-filter-kind="plan" aria-pressed="false">计划修订</button>
        <button type="button" data-filter-kind="material" aria-pressed="false">资料更新</button>
        <button type="button" data-filter-kind="site" aria-pressed="false">站点更新</button>
      </div>
      <span class="updates-count" data-updates-count role="status">当前显示 {{ updates.items.length }} 条更新记录</span>
    </div>
    <ol class="updates-timeline">
      <li v-for="item in updates.items" :key="item.id" :id="item.id" :data-update-kind="item.kind" class="update-row">
        <div class="update-row-head">
          <span class="update-badge" :class="`kind-${item.kind}`">{{ item.badge }}</span>
          <time :datetime="item.date">{{ formatDate(item.date) }}</time>
        </div>
        <h2><a :href="item.href">{{ item.title }}</a></h2>
        <p>{{ item.summary }}</p>
        <div class="update-row-links">
          <a :href="item.href">前往站内页面 <i class="pi pi-arrow-right" aria-hidden="true" /></a>
          <a v-if="item.externalUrl" :href="item.externalUrl" target="_blank" rel="noopener noreferrer">查看原提交记录</a>
        </div>
      </li>
    </ol>
  </section>
</main>

<style scoped>
.rss-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
}
.rss-alt {
  font-size: 13.5px;
  color: var(--vp-c-text-2);
  text-decoration: none;
}
.rss-alt:hover {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
}
.snapshot-meta {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.snapshot-meta div {
  padding: 14px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}
.snapshot-meta span {
  display: block;
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}
.snapshot-meta strong {
  display: block;
  margin-top: 4px;
  font-size: 15px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.updates-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}
.filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.filter-pills button {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.filter-pills button[aria-pressed="true"] {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-weight: 600;
}
.updates-count {
  font-size: 13.5px;
  color: var(--vp-c-text-2);
}
.updates-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 12px;
}
.update-row {
  padding: 18px 20px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.update-row[hidden] {
  display: none;
}
.update-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--vp-c-text-2);
}
.update-badge {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.update-badge.kind-plan {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}
.update-badge.kind-material {
  background: color-mix(in srgb, var(--vp-c-green-3, #10b981) 14%, transparent);
  color: var(--vp-c-green-1, #047857);
}
.update-badge.kind-site {
  background: color-mix(in srgb, var(--vp-c-indigo-3, #6366f1) 14%, transparent);
  color: var(--vp-c-indigo-1, #4338ca);
}
.update-row h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  line-height: 1.45;
}
.update-row h2 a {
  color: var(--vp-c-text-1);
  text-decoration: none;
}
.update-row h2 a:hover {
  color: var(--vp-c-brand-1);
}
.update-row p {
  margin: 6px 0 10px;
  font-size: 14.5px;
  color: var(--vp-c-text-2);
  max-width: none;
}
.update-row-links {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 13.5px;
  font-weight: 550;
}
.update-row-links a {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
}
@media (max-width: 820px) {
  .snapshot-meta { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .snapshot-meta { grid-template-columns: 1fr; }
}
</style>
