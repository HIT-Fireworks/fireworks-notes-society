---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<script setup lang="ts">
import { arrangementCorrectionHref, feedbackHref } from "../.vitepress/theme/course-location";
</script>

<main class="fw-page">
  <header class="fw-page-hero">
    <span class="fw-page-eyebrow">使用指南 · 常见问题</span>
    <h1>使用帮助与常见问题</h1>
    <p>先看这里：两分钟了解怎么快速找到你的课、两套教学计划有什么区别、为什么需要校园网访问，以及不会 Git 如何投稿。</p>
  </header>

  <nav class="fw-card-grid" aria-label="常见问题快速跳转">
    <a href="#cant-find" class="fw-card">
      <h2>1. 找不到我的课怎么办？</h2>
      <p>核对课号、拼音/首字母检索、校历占位排除与缺课反馈。</p>
    </a>
    <a href="#two-plans" class="fw-card">
      <h2>2. 两套教学计划有什么区别？</h2>
      <p>对比「执行教学计划」与「培养方案」，选对适合自己的一套。</p>
    </a>
    <a href="#campus-network" class="fw-card">
      <h2>3. 为什么下载/预览需要校园网？</h2>
      <p>了解校园网校验、校外 VPN 接入方式与双 CDN 线路切换。</p>
    </a>
    <a href="#how-to-contribute" class="fw-card">
      <h2>4. 不会 Git 怎么分享资料？</h2>
      <p>通过浏览器直接上传文件或预填表单，无需命令行操作。</p>
    </a>
  </nav>

  <section id="cant-find" class="fw-section">
    <h2>1. 找不到我的课 / 搜不到课号怎么办？</h2>
    <ul>
      <li><strong>多种方式都能搜</strong>：顶栏按 <code>Ctrl+K</code>（或 <code>/</code>）以及 <a href="/courses/">课程中心</a> 均支持完整课号（不区分大小写，如 <code>22ma15023</code>）、课程全称、全拼（如 <code>daishuyujihe</code>）、拼音首字母（如 <code>dsyjh</code>）和常见简称/资料标题线索（如 <code>线代</code>）。</li>
      <li><strong>按专业课表找更稳妥</strong>：如果不确定完整课号，切换到「按教学计划」→ 选择你的入学年级、学院与专业，就能按学期直接看到所有课程。</li>
      <li><strong>为什么没有「考试周」「机动周」？</strong> 考试周、放假、注册周、选课周属于校历日程占位项，会在专业课表内以日程条展示，不单独建立课程页或资料仓。</li>
      <li><strong>真的漏收录或新开课？</strong> 欢迎通过 <a :href="arrangementCorrectionHref()" target="_blank" rel="noopener noreferrer">教学安排纠错</a> 或 <a :href="feedbackHref()" target="_blank" rel="noopener noreferrer">报告缺课</a> 告诉我们，我们会对照官方教务记录核实补录。</li>
    </ul>
  </section>

  <section id="two-plans" class="fw-section">
    <h2>2. 「执行教学计划」和「培养方案」两套计划有什么区别？</h2>
    <p>在课程中心「按教学计划」模式中，你可以切换两类来源。两者的定位不同，建议在校选课与复习时优先使用<strong>执行教学计划</strong>：</p>
    <div class="fw-table-wrap">
      <table class="fw-table">
        <thead>
          <tr>
            <th>维度</th>
            <th>执行教学计划（推荐默认）</th>
            <th>培养方案</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>对应口径</strong></td>
            <td>按<strong>入学年级</strong>（如 2023–2026 级）实际下达的每学期执行排课</td>
            <td>按<strong>方案版本</strong>（如 2022 版）制定的四年指导性培养总方案</td>
          </tr>
          <tr>
            <td><strong>适用场景</strong></td>
            <td>查自己这届本学期实际要上的课、看具体学分与考核方式</td>
            <td>核对毕业总学分要求、对比跨届专业调整或查尚未下达的高年级规划</td>
          </tr>
          <tr>
            <td><strong>专项计划</strong></td>
            <td>覆盖最新的「英才」「强基」等专项执行计划，支持顶部一键筛选</td>
            <td>部分新设英才/强基方向在旧版培养方案中可能为 0，界面会提示一键切换至最新执行计划</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>提示：同一门课在不同专业中的学分、性质（必修/选修）或考核方式可能不同。选好一次你的计划后，本站会在本机记住你的选择，下次打开课程详情页时会自动把你所在计划的精确安排置顶展示。</p>
  </section>

  <section id="campus-network" class="fw-section">
    <h2>3. 为什么下载与在线预览需要校园网或校园 VPN？</h2>
    <ul>
      <li><strong>公开目录 vs 校内资料边界</strong>：课程目录、教学计划和资料文件列表对公网完全开放，校外也可以随时检索、收藏课号、查看文件大小与目录。但实际资料文件通过校内访问校验后才开放下载与在线预览，以遵守资料传播边界并避免公开盗链消耗边缘流量。</li>
      <li><strong>怎么通过校内校验？</strong> 在校内连接校园网 Wi-Fi / 有线网即可直接使用；在校外请先连接哈工大校园 VPN（确保能正常访问校内资源），再回到弹窗点击「重试」即可。</li>
      <li><strong>双线路与缓存说明</strong>：校验通过后，页面会并行探测 <strong>EdgeOne CDN</strong> 与 <strong>ESA CDN</strong> 两条边缘缓存线路以及原文件直链；如某条线路偶发拥堵，直接换另一条线路或点击「下载原文件」。</li>
      <li><strong>网络切换保护</strong>：校验结果仅在当前标签页短暂复用；如果中途断开校园网或切换移动网络，系统会自动失效旧链接并提示重新校验，不会静默给出失效地址。</li>
    </ul>
  </section>

  <section id="preview-and-batch" class="fw-section">
    <h2>4. 在线预览与批量打包下载说明</h2>
    <ul>
      <li><strong>在线预览</strong>：点击文件行右侧的眼睛图标即可在弹窗内直接预览，无需先下载到本地。目前原生支持 <strong>PDF</strong>（翻页、缩放、全文检索、复制指定页链接）、<strong>图片</strong>（PNG/JPG/WebP/GIF）、<strong>Markdown</strong>（安全只读渲染）、<strong>代码与纯文本</strong>（支持自动换行与一键复制）以及 <strong>ZIP 压缩包目录清单</strong>（只读展示文件列表与大小，绝不在线执行任何代码）。</li>
      <li><strong>批量打包 ZIP</strong>：勾选多个文件或整个目录即可在浏览器内打包下载；为保护手机内存，单批建议不超过 <strong>20 个文件且总大小 ≤ 50 MiB</strong>，超出上限时会自动拆分为多批清单，超大单文件支持单独下载。</li>
      <li><strong>分享定位链接</strong>：点击文件行右侧的链接图标可复制稳定的站内定位链接（包含课号/仓库、文件路径、快照版本与 PDF 页码），发给同学后可直达同一份文件。</li>
    </ul>
  </section>

  <section id="how-to-contribute" class="fw-section">
    <h2>5. 不会 Git 如何投稿或纠错？</h2>
    <p>完全不需要本地安装 Git！请前往 <a href="/contribute/">参与贡献与投稿指南</a>，只需登录 GitHub 网页版即可直接上传文件，或通过预填表单提交资料线索、网页纠错与教学安排纠错。</p>
    <p>如果你还有其他疑问，欢迎在 <a href="https://github.com/HIT-Fireworks/fireworks-notes-society/issues" target="_blank" rel="noopener noreferrer">GitHub Issues</a> 提出。</p>
  </section>
</main>
