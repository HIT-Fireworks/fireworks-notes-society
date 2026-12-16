
<script lang="ts">
import type { CourseDetailFile } from "../course-catalog";

export function serializeResourceFiles(files: CourseDetailFile[]): string {
  const bytes = new TextEncoder().encode(JSON.stringify(files));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
</script>

<script setup lang="ts">
import type { CourseDetailData, CourseDetailPlan } from "../course-catalog";
import { programKindHint } from "../plan-trait-display";
import {
  arrangementCorrectionHref,
  copyrightFeedbackHref,
  detailHref,
  feedbackHref,
  siteCorrectionHref,
  webUploadHref,
} from "../course-location";
import CourseNameLine from "./CourseNameLine.vue";
import RepositoryResources from "./RepositoryResources.vue";

const { course, plans } = defineProps<{ course: CourseDetailData; plans: CourseDetailPlan[] }>();
const resourceFiles = course.files;
const repository = course.repositories[0];

const readableTerm = (term: string) =>
  term
    .replace("第一学年", "大一 · ")
    .replace("第二学年", "大二 · ")
    .replace("第三学年", "大三 · ")
    .replace("第四学年", "大四 · ")
    .replace("第五学年", "大五 · ")
    .replace("秋季", "秋")
    .replace("春季", "春")
    .replace("夏季", "夏");
const sourceLabel = (sourceKind: "curriculum" | "execution") =>
  sourceKind === "execution" ? "执行教学计划" : "培养方案";
type DetailArrangement = CourseDetailData["majors"][number];
const arrangementPlan = (item: DetailArrangement) => plans[item.planIndex];
const planIdentity = (item: DetailArrangement) => {
  const plan = arrangementPlan(item);
  return plan.sourceKind === "execution"
    ? plan.entryCohort
      ? `${plan.entryCohort} 级`
      : "入学年级未标注"
    : plan.planVersion || "版本未标注";
};
const majorLabel = (item: DetailArrangement) => {
  const plan = arrangementPlan(item);
  return [
    plan.majorFullName || plan.majorName || "专业名称未标注",
    plan.programType,
  ]
    .filter(Boolean)
    .join(" · ");
};
const sectionLabel = (item: DetailArrangement) => {
  const labels: Record<string, string> = {
    "curriculum-main": "培养方案课程",
    "curriculum-requirements": "培养要求",
    "execution-main": "执行教学计划课程",
    "execution-module": "模块课程要求",
    "execution-double-degree-minor": "双学位与辅修要求",
  };
  const label = labels[item.sourceSection ?? ""] ?? "安排来源未标注";
  const relation = [
    item.moduleId ? `模块：${item.moduleId}` : "",
    item.directionKey && item.directionKey !== "0"
      ? `方向：${item.directionKey}`
      : "",
  ];
  return [label, ...relation].filter(Boolean).join(" · ");
};
const hasMultiplePlansValues =
  course.credits.length > 1 ||
  course.courseNatures.length > 1 ||
  course.assessmentMethods.length > 1;

const distinctCohorts = Array.from(new Set(course.majors.map((item) => planIdentity(item)))).sort((a, b) => b.localeCompare(a, "zh-CN"));
const distinctSchools = Array.from(new Set(course.majors.map((item) => arrangementPlan(item).school || "未标注"))).sort((a, b) => a.localeCompare(b, "zh-CN"));

const tocSections = [
  { id: "section-overview", label: "简介" },
  { id: "section-materials", label: course.hasMaterial ? `资料 (${course.fileCount})` : "资料" },
  ...(course.majors.length ? [{ id: "section-offerings", label: `开设安排 (${course.majors.length})` }] : []),
  { id: "section-relations", label: "关联与贡献" },
];
</script>

<template>
  <div class="course-detail-shell" :data-course-code="course.code">
    <nav class="detail-mobile-toc" aria-label="本页章节" data-detail-toc>
      <a v-for="sec in tocSections" :key="sec.id" :href="`#${sec.id}`" :data-toc-link="sec.id">{{ sec.label }}</a>
    </nav>

    <div class="course-detail-grid">
      <article class="course-detail">
        <nav class="course-breadcrumb" aria-label="面包屑">
          <button type="button" data-return-list hidden>返回原列表</button>
          <a href="/courses/">返回课程目录</a>
          <span aria-hidden="true">/</span>
          <span class="course-code" aria-current="page">{{ course.code }}</span>
          <button type="button" class="share-course" data-copy-course>
            <i class="pi pi-link" aria-hidden="true" /> 复制课程链接
          </button>
        </nav>

        <section id="section-overview" class="detail-section" aria-labelledby="course-title-heading">
          <header class="course-heading">
            <div class="course-code-row">
              <span class="code-badge">当前课号 · {{ course.code }}</span>
              <span v-if="course.hasMaterial" class="status-badge status-ready">已有 {{ course.fileCount }} 份资料</span>
              <span v-else-if="repository" class="status-badge status-empty">已建仓 · 待补充资料</span>
              <span v-else class="status-badge status-pending">待补充资料</span>
            </div>
            <CourseNameLine :labels="course.attributeLabels" :hints="course.attributeHints"><h1 id="course-title-heading">{{ course.name }}</h1></CourseNameLine>
            <p v-if="course.name === course.code" class="muted-note">教务未提供名称</p>
          </header>

          <section class="current-plan-card" data-current-plan-card hidden aria-label="当前教学计划安排">
            <div class="current-plan-head">
              <div>
                <span class="current-plan-eyebrow">你的教学计划安排</span>
                <h2 data-current-plan-title></h2>
              </div>
              <button type="button" class="current-plan-back" data-open-remembered-plan>回到我的计划</button>
            </div>
            <div class="current-plan-rows" data-current-plan-rows></div>
          </section>

          <p class="plan-context-banner" data-plan-mismatch-note hidden role="status"></p>

          <dl class="course-highlights" aria-label="课程基本信息">
            <div class="info-card">
              <dt>学分</dt>
              <dd>{{ course.credits.join(" / ") || "未标注" }}</dd>
            </div>
            <div class="info-card">
              <dt>总学时</dt>
              <dd>{{ course.totalHours.join(" / ") || "未标注" }}</dd>
            </div>
            <div class="info-card">
              <dt>考核方式</dt>
              <dd>{{ course.assessmentMethods.join(" / ") || "未标注" }}</dd>
            </div>
            <div class="info-card">
              <dt>课程性质</dt>
              <dd>{{ course.courseNatures.join(" / ") || "未标注" }}</dd>
              <dt class="category-label">课程类别</dt>
              <dd class="category-value">
                {{ course.courseCategories.join(" / ") || "未标注" }}
              </dd>
            </div>
            <div class="info-card info-card-wide">
              <dt>开课学院</dt>
              <dd>{{ course.offeringColleges.join("、") || "未标注" }}</dd>
            </div>
            <div class="info-card info-card-wide">
              <dt>推荐学期</dt>
              <dd>{{ course.terms.map(readableTerm).join("、") || "未标注" }}</dd>
            </div>
          </dl>
          <p v-if="hasMultiplePlansValues" class="scope-hint" data-school-union-hint>
            以上字段为全校多份教学计划的汇总范围，不同专业或年级的学分、性质与考核方式可能不同，请在下方「开设安排」按年级与学院核对。
          </p>
        </section>

        <section
          id="section-materials"
          class="resources-section detail-section"
          aria-labelledby="course-materials-heading"
        >
          <div class="materials-title">
            <h2 id="course-materials-heading">课程资料</h2>
            <div class="materials-actions">
              <a
                v-if="repository"
                class="contribute-upload"
                :class="{ primary: !course.hasMaterial }"
                :href="webUploadHref(repository.repoId)"
                target="_blank"
                rel="noopener noreferrer"
                title="在 GitHub 网页直接上传文件，无需本地安装 Git（需登录 GitHub）"
              >
                <i class="pi pi-upload" aria-hidden="true" /> 网页上传资料
              </a>
              <a
                class="contribute"
                :class="{ primary: !repository }"
                :href="feedbackHref(course)"
                target="_blank"
                rel="noopener noreferrer"
              >
                <i class="pi pi-plus" aria-hidden="true" /> {{ course.hasMaterial ? "补充资料线索" : "提交资料线索" }}
              </a>
            </div>
          </div>
          <aside
            v-if="course.repositories.length"
            class="repository-coverage"
            aria-label="资料仓库的课程覆盖范围"
          >
            <div
              v-for="repo in course.repositories"
              :key="repo.repoId"
              class="repository-scope"
            >
              <p class="repository-scope-heading">
                <span class="scope-tag">{{ repo.courseCodeCount > 1 ? "同仓共享" : "独立资料仓" }}</span>
                {{ course.repositories.length === 1 ? "当前资料仓库" : repo.repoId }}（<code>{{ repo.repoId }}</code>）包含
                <strong>{{ repo.courseCodeCount.toLocaleString("zh-CN") }}</strong>
                个课程代码。
                <a :href="repo.githubUrl" target="_blank" rel="noopener noreferrer">查看仓库源码</a>
              </p>
              <p
                v-if="repo.courseNamePreview.length"
                class="repository-course-names"
              >
                涉及课程：{{ repo.courseNamePreview.join("、")
                }}<span v-if="repo.courseNameCount !== undefined"
                  >……等 {{ repo.courseNameCount.toLocaleString("zh-CN") }} 个课程名称</span
                >
              </p>
              <p v-else class="repository-course-names">
                这些课程代码暂未提供课程名称。
              </p>
            </div>
            <p class="material-ownership-note" role="note">
              资料按物理仓库统一展示；关联同一仓库的课程共享同一份资料树。<strong>同仓不代表课程等价</strong>，不同课号或专业版本的教材、进度与考纲可能存在差异，请结合文件名与适用年级核对。
            </p>
          </aside>
          <div
            v-if="repository"
            data-resource-root
            :data-files="serializeResourceFiles(resourceFiles)"
            :data-repo-id="repository.repoId"
            :data-built-commit="repository.commit"
            :data-built-tree-sha="repository.treeSha"
          >
            <RepositoryResources :files="resourceFiles" :repo-id="repository.repoId" :built-commit="repository.commit" :built-tree-sha="repository.treeSha" />
          </div>
          <div v-else class="materials-empty">
            <strong>暂无资料</strong>
            <p>这门课已收录在课程目录中，尚未关联资料仓库。欢迎提交资料线索或浏览 <a href="/contribute/">零基础投稿指南</a>。</p>
          </div>
        </section>

        <section v-if="course.majors.length" id="section-offerings" class="course-supplement detail-section" aria-labelledby="course-offerings-heading">
          <details class="course-disclosure" open>
            <summary id="course-offerings-heading">
              <span>教学计划中的安排</span>
              <span class="disclosure-count">共 {{ course.majors.length }} 条</span>
            </summary>
            <div class="offerings-controls" data-offerings-controls>
              <label class="offerings-field">
                <span>年级 / 版本</span>
                <select data-filter-cohort aria-label="按年级或版本筛选安排">
                  <option value="">全部年级 / 版本</option>
                  <option v-for="cohort in distinctCohorts" :key="cohort" :value="cohort">{{ cohort }}</option>
                </select>
              </label>
              <label class="offerings-field">
                <span>培养学院</span>
                <select data-filter-school aria-label="按培养学院筛选安排">
                  <option value="">全部培养学院</option>
                  <option v-for="school in distinctSchools" :key="school" :value="school">{{ school }}</option>
                </select>
              </label>
              <label class="offerings-field offerings-search">
                <span>专业关键词</span>
                <input type="search" data-filter-major placeholder="输入专业名称或代码" aria-label="按专业名称或代码筛选安排" />
              </label>
              <div class="offerings-status">
                <span data-offerings-count role="status">共 {{ course.majors.length }} 条</span>
                <button type="button" class="text-action" data-filter-reset hidden>重置筛选</button>
              </div>
            </div>
            <div class="table-scroll">
              <table
                class="curriculum-table"
                data-offerings-table
                :data-default-credit="course.credits.length === 1 ? course.credits[0] : ''"
                :data-default-hours="course.totalHours.length === 1 ? course.totalHours[0] : ''"
                :data-default-assessment="course.assessmentMethods.length === 1 ? course.assessmentMethods[0] : ''"
                :data-default-nature="course.courseNatures.length === 1 ? course.courseNatures[0] : ''"
              >
                <thead>
                  <tr>
                    <th>来源</th>
                    <th>版本 / 年级</th>
                    <th>培养学院</th>
                    <th>专业</th>
                    <th>安排</th>
                    <th>学期</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="item in course.majors"
                    :key="item.occurrenceId"
                    :data-occurrence-id="item.occurrenceId"
                    :data-plan-id="arrangementPlan(item).id"
                    :data-cohort="planIdentity(item)"
                    :data-school="arrangementPlan(item).school || '未标注'"
                    :data-major="majorLabel(item)"
                    :data-major-code="arrangementPlan(item).majorCode || ''"
                    :data-source="sourceLabel(arrangementPlan(item).sourceKind)"
                    :data-term="readableTerm(item.term)"
                    :data-section="sectionLabel(item)"
                  >
                    <td data-label="来源">
                      {{ sourceLabel(arrangementPlan(item).sourceKind) }}
                    </td>
                    <td data-label="版本 / 年级">{{ planIdentity(item) }}</td>
                    <td data-label="培养学院">
                      {{ arrangementPlan(item).school || "未标注" }}
                    </td>
                    <td data-label="专业" :title="programKindHint(arrangementPlan(item).planTraits)">
                      {{ majorLabel(item) }}
                      <span class="major-code">{{ arrangementPlan(item).majorCode || "代码未标注" }}</span>
                    </td>
                    <td data-label="安排">{{ sectionLabel(item) }}</td>
                    <td data-label="学期">{{ readableTerm(item.term) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="offerings-more-wrap" data-offerings-more-wrap hidden>
              <button type="button" class="offerings-more" data-offerings-more>展开全部安排</button>
            </div>
          </details>
        </section>
        <div v-else class="course-supplement">
          <details class="course-disclosure">
            <summary>教学计划中的安排</summary>
            <p class="arrangements-empty">教学计划中暂无专业覆盖信息。</p>
          </details>
        </div>

        <section id="section-relations" class="relations-section detail-section" aria-labelledby="course-relations-heading">
          <h2 id="course-relations-heading">课程关联与贡献反馈</h2>
          <div class="relation-cards">
            <div class="relation-card">
              <div class="relation-card-head">
                <span class="relation-pill pill-current">当前课号</span>
                <strong class="course-code">{{ course.code }}</strong>
              </div>
              <p class="relation-title">{{ course.name }}</p>
              <p v-if="course.aliases.length" class="relation-meta">
                同码历史 / 变体名称：{{ course.aliases.join("、") }}
              </p>
              <p class="relation-note">本页信息与链接固定对应此唯一官方课号。</p>
            </div>

            <div v-if="repository && repository.courseCodeCount > 1" class="relation-card">
              <div class="relation-card-head">
                <span class="relation-pill pill-shared">同仓共享课号</span>
                <span class="relation-count">共 {{ repository.courseCodeCount }} 个课号</span>
              </div>
              <p class="relation-note">以下课号与本课共享 <code>{{ repository.repoId }}</code> 资料仓（共享仅代表资料存放边界，不代表课程等价或学分互认）：</p>
              <ul v-if="repository.otherCodes?.length" class="sibling-codes">
                <li v-for="sibling in repository.otherCodes" :key="sibling.code">
                  <a :href="detailHref(sibling.code)">
                    <span class="course-code">{{ sibling.code }}</span>
                    <span>{{ sibling.name }}</span>
                  </a>
                </li>
              </ul>
              <p v-if="repository.courseCodeCount - 1 > (repository.otherCodes?.length ?? 0)" class="relation-meta">
                其余 {{ (repository.courseCodeCount - 1 - (repository.otherCodes?.length ?? 0)).toLocaleString("zh-CN") }} 个课号可在
                <a :href="repository.githubUrl" target="_blank" rel="noopener noreferrer">仓库 README</a> 中查看完整映射。
              </p>
            </div>

            <div class="relation-card">
              <div class="relation-card-head">
                <span class="relation-pill pill-related">相关课程</span>
              </div>
              <p class="relation-note">按课程名称在全校目录中对比不同版本、学分或学院开设的同名/相近课程（不替代教务官方先修要求）：</p>
              <a
                class="relation-search-link"
                href="/courses/"
                :data-search-keyword="course.name"
              >
                <i class="pi pi-search" aria-hidden="true" /> 搜索「{{ course.name }}」相关课程
              </a>
            </div>
          </div>

          <div class="feedback-panel" aria-label="贡献与纠错入口">
            <div class="feedback-head">
              <h3>参与贡献与问题反馈</h3>
              <a href="/contribute/" class="guide-link">零基础投稿指南 <i class="pi pi-arrow-right" aria-hidden="true" /></a>
            </div>
            <div class="feedback-grid">
              <a
                v-if="repository"
                class="feedback-action action-primary"
                :href="webUploadHref(repository.repoId)"
                target="_blank"
                rel="noopener noreferrer"
              >
                <strong><i class="pi pi-upload" aria-hidden="true" /> 补这门课（网页上传）</strong>
                <span>免本地 Git，登录 GitHub 直接上传笔记、试卷或课件。</span>
              </a>
              <a
                class="feedback-action"
                :class="{ 'action-primary': !repository }"
                :href="feedbackHref(course)"
                target="_blank"
                rel="noopener noreferrer"
              >
                <strong><i class="pi pi-plus-circle" aria-hidden="true" /> 提交资料线索</strong>
                <span>无资料仓或不便直传？预填课号提交 Issue 由维护者整理。</span>
              </a>
              <a
                v-if="repository"
                class="feedback-action"
                :href="repository.githubUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                <strong><i class="pi pi-github" aria-hidden="true" /> 查看资料仓源码</strong>
                <span>浏览仓库完整目录、提交历史与 README 映射。</span>
              </a>
              <a
                class="feedback-action"
                :href="arrangementCorrectionHref(course)"
                target="_blank"
                rel="noopener noreferrer"
              >
                <strong><i class="pi pi-calendar" aria-hidden="true" /> 教学安排纠错</strong>
                <span>反馈学分、学期、必选性质、考核方式或缺失专业安排。</span>
              </a>
              <a
                class="feedback-action"
                :href="siteCorrectionHref(course)"
                target="_blank"
                rel="noopener noreferrer"
              >
                <strong><i class="pi pi-wrench" aria-hidden="true" /> 网页纠错</strong>
                <span>报告页面显示异常、预览故障或失效链接。</span>
              </a>
              <a class="feedback-action" :href="copyrightFeedbackHref()">
                <strong><i class="pi pi-shield" aria-hidden="true" /> 版权与下架反馈</strong>
                <span>非公开申诉与下架渠道，无需在公开页面暴露个人信息。</span>
              </a>
            </div>
          </div>
        </section>
      </article>

      <aside class="detail-desktop-toc" aria-label="本页目录" data-detail-toc>
        <div class="toc-sticky">
          <p class="toc-heading">本页目录</p>
          <ul>
            <li v-for="sec in tocSections" :key="sec.id">
              <a :href="`#${sec.id}`" :data-toc-link="sec.id">{{ sec.label }}</a>
            </li>
          </ul>
          <div class="toc-quick-links">
            <a href="/contribute/">投稿指南</a>
            <a href="/help/">使用帮助</a>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.course-detail-shell {
  width: 100%;
  max-width: 1260px;
  margin: 0 auto;
  padding: 0 24px 72px;
  color: var(--vp-c-text-1);
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.detail-mobile-toc {
  display: none;
}
.course-detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 210px;
  gap: 36px;
  align-items: start;
}
.course-detail {
  min-width: 0;
  padding-top: 28px;
}
.detail-section {
  scroll-margin-top: calc(var(--vp-nav-height) + 64px);
}
.detail-desktop-toc {
  padding-top: 32px;
}
.toc-sticky {
  position: sticky;
  top: calc(var(--vp-nav-height) + 24px);
  padding-left: 16px;
  border-left: 1px solid var(--vp-c-divider);
}
.toc-heading {
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--vp-c-text-3);
}
.toc-sticky ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
}
.toc-sticky li a {
  display: block;
  padding: 7px 10px;
  border-radius: 7px;
  font-size: 13.5px;
  color: var(--vp-c-text-2);
  text-decoration: none;
  transition: color 0.15s, background 0.15s;
}
.toc-sticky li a:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
}
.toc-sticky li a[aria-current="location"] {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  font-weight: 600;
}
.toc-quick-links {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--vp-c-divider);
  display: flex;
  gap: 14px;
  font-size: 12.5px;
}
.toc-quick-links a {
  color: var(--vp-c-text-2);
  text-decoration: none;
}
.toc-quick-links a:hover {
  color: var(--vp-c-brand-1);
}

.course-breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  color: var(--vp-c-text-2);
  font-size: 13.5px;
}
.course-breadcrumb button {
  min-height: 44px;
  padding: 0 10px;
  border-radius: 8px;
  color: var(--vp-c-brand-1);
}
.course-breadcrumb button:hover {
  background: var(--vp-c-bg-soft);
}
.share-course {
  margin-left: auto;
}
.course-code-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.code-badge,
.status-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 500;
}
.code-badge {
  font-family: var(--vp-font-family-mono);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-1);
}
.status-ready {
  background: color-mix(in srgb, var(--vp-c-green-3, #10b981) 14%, transparent);
  color: var(--vp-c-green-1, #047857);
}
.status-empty,
.status-pending {
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
}
.course-heading {
  margin-bottom: 20px;
}
.course-heading h1 {
  margin: 0;
  font-size: clamp(26px, 3.2vw, 34px);
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
}
.muted-note {
  margin: 6px 0 0;
  color: var(--vp-c-text-2);
  font-size: 14px;
}

.current-plan-card {
  margin: 0 0 20px;
  padding: 16px 18px;
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 42%, var(--vp-c-divider));
  border-radius: 12px;
  background: var(--vp-c-brand-soft);
}
.current-plan-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.current-plan-eyebrow {
  display: inline-block;
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
}
.current-plan-head h2 {
  margin: 2px 0 0;
  font-size: 16px;
  font-weight: 650;
  line-height: 1.4;
}
.current-plan-back {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 35%, var(--vp-c-divider));
  background: var(--vp-c-bg);
  color: var(--vp-c-brand-1);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}
.current-plan-back:hover {
  background: var(--vp-c-bg-soft);
}
.current-plan-rows {
  display: grid;
  gap: 10px;
}
.current-plan-rows :deep(.plan-match-row) {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px 14px;
  padding: 12px 14px;
  border-radius: 9px;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
}
@media (max-width: 600px) {
  .current-plan-rows :deep(.plan-match-row) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.current-plan-rows :deep(.plan-match-cell) {
  display: grid;
  gap: 2px;
}
.current-plan-rows :deep(.plan-match-cell span) {
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.current-plan-rows :deep(.plan-match-cell strong) {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}
.plan-context-banner {
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 9px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 13.5px;
}

.course-highlights {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: stretch;
  gap: 12px;
  margin: 0 0 12px;
}
.info-card {
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}
.info-card dt {
  color: var(--vp-c-text-2);
  font-size: 12.5px;
}
.info-card dd {
  margin: 4px 0 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.info-card-wide {
  grid-column: span 2;
}
.info-card-wide dd {
  font-size: 14.5px;
  font-weight: 500;
}
.info-card .category-label {
  display: inline;
  margin-right: 6px;
}
.info-card .category-value {
  display: inline;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
  font-weight: 400;
}
.scope-hint {
  margin: 0 0 28px;
  color: var(--vp-c-text-2);
  font-size: 13.5px;
}

.resources-section {
  margin-top: 28px;
}
.materials-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.resources-section h2,
.relations-section h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
  line-height: 1.4;
}
.materials-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.course-detail .contribute,
.course-detail .contribute-upload {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 9px;
  font-size: 14px;
  font-weight: 500;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-brand-1);
  text-decoration: none;
}
.course-detail .contribute:hover,
.course-detail .contribute-upload:hover {
  border-color: var(--vp-c-brand-1);
  text-decoration: none;
}
.course-detail .contribute.primary,
.course-detail .contribute-upload.primary {
  border-color: transparent;
  color: #ffffff;
  background: var(--vp-c-brand-3);
  font-weight: 600;
}
.course-detail .contribute.primary:hover,
.course-detail .contribute-upload.primary:hover {
  background: var(--vp-c-brand-2);
}
.contribute i,
.contribute-upload i {
  font-size: 13px;
}
.course-detail a {
  color: var(--vp-c-brand-1);
  text-decoration: none;
}
.course-detail a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.course-detail a:focus-visible,
.course-detail button:focus-visible,
.course-disclosure summary:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 3px;
  border-radius: 4px;
}
.course-code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.85em;
}
.materials-empty {
  padding: 32px 20px;
  border: 1px dashed var(--vp-c-divider);
  border-radius: 12px;
  text-align: center;
  font-size: 15px;
}
.materials-empty p {
  margin: 8px 0 0;
  color: var(--vp-c-text-2);
}
.repository-coverage {
  margin-bottom: 18px;
  padding: 14px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  font-size: 13.5px;
}
.scope-tag {
  display: inline-block;
  margin-right: 6px;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 12px;
  font-weight: 600;
}
.repository-scope + .repository-scope {
  margin-top: 12px;
}
.repository-scope-heading {
  margin: 0;
  color: var(--vp-c-text-1);
}
.repository-course-names {
  margin: 6px 0 0;
  color: var(--vp-c-text-2);
  line-height: 1.7;
}
.material-ownership-note {
  margin: 12px 0 0;
  padding-top: 10px;
  border-top: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
  line-height: 1.7;
}

.course-supplement {
  margin-top: 36px;
  border-top: 1px solid var(--vp-c-divider);
}
.course-disclosure {
  border-bottom: 1px solid var(--vp-c-divider);
}
.course-disclosure summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 14px 0;
  font-size: 18px;
  font-weight: 650;
  cursor: pointer;
  list-style: none;
}
.course-disclosure summary::-webkit-details-marker {
  display: none;
}
.disclosure-count {
  font-size: 13px;
  font-weight: 500;
  color: var(--vp-c-text-2);
  font-variant-numeric: tabular-nums;
}
.offerings-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  gap: 10px;
  align-items: end;
  margin: 4px 0 16px;
  padding: 12px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}
.offerings-field {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.offerings-field span {
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.offerings-field select,
.offerings-field input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 14px;
}
.offerings-status {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 13px;
  color: var(--vp-c-text-2);
  white-space: nowrap;
}
.text-action {
  min-height: 44px;
  padding: 0 10px;
  color: var(--vp-c-brand-1);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.table-scroll {
  overflow-x: auto;
}
.curriculum-table {
  width: 100%;
  margin: 0 0 16px;
  border-collapse: collapse;
  table-layout: auto;
  text-align: left;
  font-size: 14px;
}
.curriculum-table th,
.curriculum-table td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--vp-c-divider);
  vertical-align: top;
}
.curriculum-table th {
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  font-weight: 550;
  white-space: nowrap;
}
.curriculum-table tbody tr[data-is-my-plan="true"] {
  background: var(--vp-c-brand-soft);
}
.curriculum-table tbody tr:last-child td {
  border-bottom: 0;
}
.major-code {
  display: block;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}
.row-arrangement-meta {
  display: block;
  margin-top: 3px;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.offerings-more-wrap {
  display: flex;
  justify-content: center;
  padding: 4px 0 20px;
}
.offerings-more {
  min-height: 44px;
  padding: 0 20px;
  border-radius: 9px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-brand-1);
  font-size: 14px;
  font-weight: 550;
  cursor: pointer;
}
.offerings-more:hover {
  border-color: var(--vp-c-brand-1);
}
.arrangements-empty {
  margin: 0 0 20px;
  color: var(--vp-c-text-2);
  font-size: 14px;
}

.relations-section {
  margin-top: 36px;
  padding-top: 28px;
  border-top: 1px solid var(--vp-c-divider);
}
.relation-cards {
  display: grid;
  gap: 14px;
  margin-top: 16px;
}
.relation-card {
  padding: 16px 18px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.relation-card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.relation-pill {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.pill-current {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}
.pill-shared {
  background: color-mix(in srgb, var(--vp-c-yellow-3, #eab308) 18%, transparent);
  color: var(--vp-c-yellow-1, #a16207);
}
.pill-related {
  background: color-mix(in srgb, var(--vp-c-indigo-3, #6366f1) 16%, transparent);
  color: var(--vp-c-indigo-1, #4338ca);
}
.relation-count {
  font-size: 13px;
  color: var(--vp-c-text-2);
}
.relation-title {
  margin: 8px 0 4px;
  font-size: 16px;
  font-weight: 600;
}
.relation-note,
.relation-meta {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--vp-c-text-2);
}
.sibling-codes {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.sibling-codes a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 13px;
}
.sibling-codes a:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  text-decoration: none;
}
.relation-search-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 9px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  font-size: 14px;
  font-weight: 550;
}
.relation-search-link:hover {
  border-color: var(--vp-c-brand-1);
  text-decoration: none;
}

.feedback-panel {
  margin-top: 24px;
}
.feedback-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.feedback-head h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
}
.guide-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 550;
}
.feedback-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.feedback-action {
  display: grid;
  gap: 5px;
  padding: 14px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition: border-color 0.15s;
}
.feedback-action:hover {
  border-color: var(--vp-c-brand-1);
  text-decoration: none;
}
.feedback-action strong {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14.5px;
  color: var(--vp-c-text-1);
}
.feedback-action strong i {
  color: var(--vp-c-brand-1);
  font-size: 14px;
}
.feedback-action span {
  font-size: 13px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}
.feedback-action.action-primary {
  border-color: color-mix(in srgb, var(--vp-c-brand-1) 42%, var(--vp-c-divider));
  background: var(--vp-c-brand-soft);
}

@media (max-width: 1120px) {
  .course-detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .detail-desktop-toc {
    display: none;
  }
  .detail-mobile-toc {
    position: sticky;
    top: var(--vp-nav-height);
    z-index: 20;
    display: flex;
    gap: 8px;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 -24px;
    padding: 8px 24px;
    background: color-mix(in srgb, var(--vp-c-bg) 94%, transparent);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--vp-c-divider);
  }
  .detail-mobile-toc::-webkit-scrollbar {
    display: none;
  }
  .detail-mobile-toc a {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--vp-c-divider);
    background: var(--vp-c-bg-soft);
    color: var(--vp-c-text-2);
    font-size: 13.5px;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
  }
  .detail-mobile-toc a[aria-current="location"] {
    border-color: var(--vp-c-brand-1);
    background: var(--vp-c-brand-soft);
    color: var(--vp-c-brand-1);
    font-weight: 600;
  }
}

@media (max-width: 820px) {
  .offerings-controls {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .feedback-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .course-detail-shell {
    padding: 0 16px 56px;
  }
  .detail-mobile-toc {
    margin: 0 -16px;
    padding: 8px 16px;
  }
  .course-detail {
    padding-top: 18px;
  }
  .course-heading h1 {
    font-size: 25px;
  }
  .course-highlights {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .info-card {
    padding: 12px;
  }
  .offerings-controls {
    grid-template-columns: 1fr;
  }
  .feedback-grid {
    grid-template-columns: 1fr;
  }
  .curriculum-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .curriculum-table tbody,
  .curriculum-table tr,
  .curriculum-table td {
    display: block;
  }
  .curriculum-table tr {
    padding: 12px 0;
    border-top: 1px solid var(--vp-c-divider);
  }
  .curriculum-table td {
    display: grid;
    grid-template-columns: 5.5rem minmax(0, 1fr);
    gap: 10px;
    padding: 3px 0;
    border: 0;
  }
  .curriculum-table td::before {
    content: attr(data-label);
    color: var(--vp-c-text-2);
  }
}
</style>
