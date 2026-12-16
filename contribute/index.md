---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<script setup lang="ts">
import {
  arrangementCorrectionHref,
  copyrightFeedbackHref,
  feedbackHref,
  siteCorrectionHref,
} from "../.vitepress/theme/course-location";
</script>

<main class="fw-page">
  <header class="fw-page-hero">
    <span class="fw-page-eyebrow">参与共建 · 免本地 Git</span>
    <h1>参与贡献与投稿指南</h1>
    <p>不需要在电脑上安装 Git 或敲命令行。只需在浏览器里登录 GitHub，就能直接上传笔记、试卷与课件，或反馈教学计划与页面错误。</p>
  </header>

  <section aria-label="按目标选择入口">
    <div class="fw-card-grid">
      <a href="/courses/" class="fw-card fw-card-primary">
        <h2><i class="pi pi-upload" aria-hidden="true" /> 1. 补一门课的资料（网页直传）</h2>
        <p>先在课程中心搜到对应课号，进入详情页点击「网页上传资料」，即可在 GitHub 网页直接拖入文件并提交 PR。</p>
      </a>
      <a :href="feedbackHref()" target="_blank" rel="noopener noreferrer" class="fw-card">
        <h2><i class="pi pi-plus-circle" aria-hidden="true" /> 2. 提交资料线索（无仓 / 待建仓）</h2>
        <p>如果该课号尚未关联资料仓库，或不方便自行整理目录，点击预填表单提交线索，由维护者协助归档。</p>
      </a>
      <a :href="arrangementCorrectionHref()" target="_blank" rel="noopener noreferrer" class="fw-card">
        <h2><i class="pi pi-calendar" aria-hidden="true" /> 3. 教学安排与课表纠错</h2>
        <p>发现某个专业缺课、学分/学期/考核方式有出入，或专项计划标识不准确？点此按教务信息提交核对。</p>
      </a>
      <a :href="siteCorrectionHref()" target="_blank" rel="noopener noreferrer" class="fw-card">
        <h2><i class="pi pi-wrench" aria-hidden="true" /> 4. 网页内容与交互纠错</h2>
        <p>遇到页面排版异常、文件预览失败、搜索漏召回或失效链接？提交网页纠错 Issue。</p>
      </a>
    </div>
    <div class="fw-callout">
      <strong>涉及版权归属、个人信息误传或下架请求？</strong> 请勿在公开 Issue 暴露个人身份证明或联系方式，直接通过 <a :href="copyrightFeedbackHref()">版权与下架非公开反馈渠道</a> 联系维护团队。
    </div>
  </section>

  <section id="web-upload" class="fw-section">
    <h2>零基础网页上传资料（4 步完成，无需本地 Git）</h2>
    <ol>
      <li><strong>找到你的课程</strong>：前往 <a href="/courses/">课程中心</a>，按课号、课程名或教学计划打开对应课程详情页。</li>
      <li><strong>进入目标资料仓</strong>：在「课程资料」区点击 <strong>网页上传资料</strong>（需登录 GitHub 账号；若暂未建仓则点击「提交资料线索」）。</li>
      <li><strong>放入规范分类目录</strong>：上传文件时，请在资料仓对应中文根目录下存放，例如 <code>笔记/</code>、<code>试卷/</code>、<code>课件/</code>。如果该仓库关联多个课程代码，建议在分类下再建课程名称子目录，如 <code>笔记/代数与几何/2026秋笔记.pdf</code>。</li>
      <li><strong>提交更改（Pull Request）</strong>：在页面底部填写简短说明（例如「补充 2025 秋期末回忆卷及参考答案」），点击绿色提交按钮创建 Pull Request。合并后网站会自动同步文件目录。</li>
    </ol>
    <p>如果只上传单个文件或补充课程文字介绍，也完全可以在 GitHub 网页版直接编辑提交，不需要克隆整个仓库。</p>
  </section>

  <section id="categories" class="fw-section">
    <h2>资料分类目录规范（11 个标准中文分类）</h2>
    <p>所有资料仓统一沿用以下根级分类，请勿自行新建其他根目录名称：</p>
    <div class="fw-table-wrap">
      <table class="fw-table">
        <thead>
          <tr>
            <th>目录名</th>
            <th>适用内容</th>
            <th>命名建议</th>
          </tr>
        </thead>
        <tbody>
          <tr><td><code>教材</code></td><td>教材、参考书、官方讲义</td><td>标明书名、作者与版次</td></tr>
          <tr><td><code>笔记</code></td><td>手写/电子课堂笔记、复习提纲、知识点总结</td><td>标明年级或学期、适用版本与覆盖章节</td></tr>
          <tr><td><code>课件</code></td><td>公开课 PPT / PDF 讲义</td><td>按章节编号，如 <code>01-绪论.pdf</code></td></tr>
          <tr><td><code>试卷</code></td><td>历年试题、回忆卷、模拟题与参考解答</td><td>标明学期、期中/期末、真题或回忆、是否含答案</td></tr>
          <tr><td><code>作业</code></td><td>课后习题、大作业说明与参考思路</td><td>标明作业序号与年份</td></tr>
          <tr><td><code>实验</code></td><td>实验指导、代码框架、报告参考与环境配置</td><td>标明实验号、软件环境与适用专业</td></tr>
          <tr><td><code>软件</code></td><td>课程配套工具与安装包说明</td><td>保留必要目录结构，注明版本</td></tr>
          <tr><td><code>教程</code></td><td>环境搭建、LaTeX、工具使用教程</td><td>清晰标注适用系统与工具版本</td></tr>
          <tr><td><code>模板</code></td><td>实验报告、论文、PPT 模板</td><td>注明格式（Word / LaTeX / PPTX）</td></tr>
          <tr><td><code>项目</code></td><td>课程设计、综合项目开源示例</td><td>附简短 <code>README.md</code> 说明运行方式</td></tr>
          <tr><td><code>其他</code></td><td>无法归入以上类别的合规学习资料</td><td>文件名清晰可读即可</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="rules" class="fw-section">
    <h2>投稿前核对清单与许可说明</h2>
    <ul>
      <li><strong>保护隐私</strong>：请勿在文档或截图里保留学号、姓名（若希望匿名）、手机号或教师私人联系方式。</li>
      <li><strong>尊重版权</strong>：仅上传你有权分享的原创笔记或公开合规资料，请勿上传未经许可的商业题库或保密试卷。</li>
      <li><strong>清晰适用性</strong>：若资料针对特定专业、分级（如 A/B/C 类或强基/英才版），请在文件名或提交说明里注明，避免误导其他同学。</li>
      <li><strong>开源与共享协议</strong>：站点代码采用 <strong>MPL-2.0</strong> 许可；同学提交的原创文字与笔记默认按 <strong>CC BY-NC-SA 4.0</strong>（署名-非商业性使用-相同方式共享）发布；署名或匿名均支持。</li>
    </ul>
    <p>想查看完整的开发者协作流程或本地开发环境配置？可阅读仓库根目录的 <a href="https://github.com/HIT-Fireworks/fireworks-notes-society/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener noreferrer">CONTRIBUTING.md</a>。</p>
  </section>
</main>
