---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<script setup lang="ts">
import { data as updates } from "../.vitepress/theme/components/site-updates.data.mjs";
const fmt = (n: number) => n.toLocaleString("zh-CN");
</script>

<main class="fw-page">
  <header class="fw-page-hero">
    <span class="fw-page-eyebrow">HIT-Fireworks · 开源学习社区</span>
    <h1>关于薪火笔记社</h1>
    <p>薪火笔记社（HIT-Fireworks）是由哈尔滨工业大学同学发起并持续维护的开源课程目录与学习资料共享平台，希望让每一届同学都能更轻松地找到适合自己计划的笔记、讲义与复习参考。</p>
  </header>

  <section aria-label="当前收录规模">
    <div class="about-stats">
      <div><span>收录课程</span><strong>{{ fmt(updates.stats.courseCount) }}</strong></div>
      <div><span>已有资料课号</span><strong>{{ fmt(updates.stats.materialCourseCount) }}</strong></div>
      <div><span>教学计划</span><strong>{{ fmt(updates.stats.planCount) }}</strong></div>
      <div><span>资料仓库 / 文件</span><strong>{{ fmt(updates.stats.activeRepositoryCount) }} 仓 · {{ fmt(updates.stats.fileCount) }} 份</strong></div>
    </div>
  </section>

  <section class="fw-section">
    <h2>数据来源与组织方式</h2>
    <ul>
      <li><strong>独立课号身份</strong>：每门课程以完整官方课号为唯一稳定地址（<code>/courses/&lt;课号&gt;</code>），不把同名不同码的课程混为一谈，也不因专业不同而复制多份重复页面。</li>
      <li><strong>教学计划与执行排课</strong>：由中心注册表 <a href="https://github.com/HIT-Fireworks/fireworks-course-registry-v2" target="_blank" rel="noopener noreferrer">fireworks-course-registry-v2</a> 统一维护各届执行教学计划、培养方案与专项计划属性，定期校验并同步至主站。</li>
      <li><strong>实体资料仓与真实 Git Tree</strong>：资料按课程或主题存放在 <a href="https://github.com/HIT-Fireworks" target="_blank" rel="noopener noreferrer">HIT-Fireworks</a> 组织下的独立仓库中，网站构建期与运行时均以仓库真实 Git Tree 为准，透明标注同仓共享边界。</li>
      <li><strong>开放可验证的技术架构</strong>：本站基于 VitePress MPA 静态构建、Vue 3、Tailwind CSS 与 PrimeVue，代码完全开源；每日自动核对资料仓提交与注册表版本。</li>
    </ul>
  </section>

  <section class="fw-section">
    <h2>开源仓库与社区入口</h2>
    <div class="fw-card-grid">
      <a href="https://github.com/HIT-Fireworks/fireworks-notes-society" target="_blank" rel="noopener noreferrer" class="fw-card">
        <h3>主站源码仓</h3>
        <p>VitePress 前端页面、检索、预览组件与部署配置（MPL-2.0）。</p>
      </a>
      <a href="https://github.com/HIT-Fireworks/fireworks-course-registry-v2" target="_blank" rel="noopener noreferrer" class="fw-card">
        <h3>课程注册表仓</h3>
        <p>课程代码描述、教学计划分片、分类规则与资料仓路由边界。</p>
      </a>
      <a href="https://github.com/HIT-Fireworks/fireworks-repos-management-v2" target="_blank" rel="noopener noreferrer" class="fw-card">
        <h3>维护管理工具</h3>
        <p>用于教务计划核对、仓库初始化与一致化校验的开源工具。</p>
      </a>
      <a href="/friends/" class="fw-card">
        <h3>友站与兄弟项目</h3>
        <p>查看 HITCS、HITSZ 课程攻略共享计划、HOAHRB 等校内开源学习项目。</p>
      </a>
    </div>
  </section>

  <section class="fw-section">
    <h2>致谢与贡献者</h2>
    <p>薪火笔记社的每一份笔记、每一条课表修正与每一次前端体验打磨，都来自热心同学的接力分享。感谢所有通过 Pull Request、Issue 线索与资料整理参与建设的贡献者！</p>
    <p>你可以在 <a href="https://github.com/HIT-Fireworks/fireworks-notes-society/graphs/contributors" target="_blank" rel="noopener noreferrer">GitHub 贡献者列表</a> 查看代码与文档贡献记录，也欢迎通过 <a href="/contribute/">投稿指南</a> 加入我们（支持署名或匿名贡献）。</p>
  </section>

  <section class="fw-section">
    <h2>许可协议分层</h2>
    <ul>
      <li><strong>网站与工具代码</strong>：遵循 <a href="https://github.com/HIT-Fireworks/fireworks-notes-society/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Mozilla Public License 2.0 (MPL-2.0)</a>。</li>
      <li><strong>社团与同学原创笔记</strong>：遵循 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>（署名-非商业性使用-相同方式共享）。</li>
      <li><strong>第三方电子教材与资料</strong>：均来源于公开共享平台，仅限个人学习与研究交流，严禁商用；如涉及权益问题请参见 <a href="/privacy/#copyright">版权与下架反馈</a>。</li>
    </ul>
  </section>
</main>

<style scoped>
.about-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.about-stats div {
  padding: 16px 18px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.about-stats span {
  display: block;
  font-size: 13px;
  color: var(--vp-c-text-2);
}
.about-stats strong {
  display: block;
  margin-top: 6px;
  font-size: 21px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 820px) {
  .about-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 480px) {
  .about-stats { grid-template-columns: 1fr; }
}
</style>
