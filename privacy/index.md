---
layout: page
sidebar: false
outline: false
lastUpdated: false
---

<main class="fw-page">
  <header class="fw-page-hero">
    <span class="fw-page-eyebrow">透明 · 最小必要 · 可清除</span>
    <h1>隐私说明与版权反馈</h1>
    <p>薪火笔记社无需注册账号即可检索课程与教学计划。本页如实说明本站的本地数据存储、网络请求边界、许可分层与非公开版权下架流程。</p>
  </header>

  <section id="local-storage" class="fw-section">
    <h2>1. 本地浏览器存储（仅保存在你的设备）</h2>
    <p>为了减少重复选专业和保持阅读连续性，本站仅在你的浏览器本地保存少量偏好，<strong>不会上传至任何服务器，也不会附带进你分享给他人的课程链接中</strong>：</p>
    <div class="fw-table-wrap">
      <table class="fw-table">
        <thead>
          <tr>
            <th>存储键 / 位置</th>
            <th>用途</th>
            <th>生命周期</th>
          </tr>
        </thead>
        <tbody>
          <tr><td><code>vitepress-theme-appearance</code> (localStorage)</td><td>记住浅色 / 深色外观偏好</td><td>长期保存，直到清除</td></tr>
          <tr><td><code>fw:last-plan</code> (localStorage)</td><td>记住你上次查看的教学计划与学期，便于首页快捷继续与课程详情置顶你的安排</td><td>长期保存，可随时一键清除</td></tr>
          <tr><td><code>fw:next-navigation</code> (sessionStorage)</td><td>首页/详情页跳转到课程中心时传递一次性搜索词或返回标记</td><td>单次导航后立即删除</td></tr>
          <tr><td>浏览器 <code>history.state</code></td><td>从课程详情返回列表时恢复原筛选条件与滚动位置</td><td>仅当前标签页历史有效</td></tr>
        </tbody>
      </table>
    </div>
    <div class="privacy-clear-box">
      <button type="button" class="fw-btn" data-clear-preferences>
        <i class="pi pi-trash" aria-hidden="true" /> 清除本机保存的计划与导航记录
      </button>
      <span class="privacy-status" data-clear-preferences-status role="status"></span>
    </div>
  </section>

  <section id="network" class="fw-section">
    <h2>2. 网络请求与第三方服务边界</h2>
    <ul>
      <li><strong>静态托管与双 CDN 线路</strong>：本站静态页面与受控资料代理运行在 EdgeOne 与 ESA 边缘节点上，节点会按常规 HTTP 机制处理访问请求与缓存。</li>
      <li><strong>校园网访问校验</strong>：仅在你点击资料预览、单文件下载或批量打包时，浏览器才请求 <code>/campus-verify.json</code> 校验当前网络是否可访问校内资源；普通浏览课程目录和文件列表不会触发该校验。</li>
      <li><strong>无广告追踪器</strong>：本站不集成第三方广告 SDK、画像追踪脚本或跨站 Cookie。</li>
      <li><strong>外部跳转</strong>：当你主动点击「查看仓库源码」「网页上传资料」「提交线索」或友站链接时，将前往 GitHub 或对应外部站点，遵循目标站点的隐私政策。</li>
    </ul>
  </section>

  <section id="licenses" class="fw-section">
    <h2>3. 许可声明与内容边界</h2>
    <ul>
      <li><strong>代码层（MPL-2.0）</strong>：本网站前端、构建脚本与工具代码开源，遵循 Mozilla Public License 2.0。</li>
      <li><strong>原创内容层（CC BY-NC-SA 4.0）</strong>：由薪火笔记社与同学原创贡献的笔记、攻略与说明文档，按署名-非商业性使用-相同方式共享 4.0 许可提供。</li>
      <li><strong>第三方资料声明</strong>：仓库内历史收录的电子教材均来源于公开共享平台，来源说明不构成商业再分发授权，仅限个人学习与研究交流，严禁任何形式的售卖或商业使用。</li>
    </ul>
  </section>

  <section id="copyright" class="fw-section">
    <h2>4. 版权与隐私下架反馈（非公开渠道）</h2>
    <div class="fw-callout">
      <strong>无需在公开 Issue 暴露身份证明或个人联系方式。</strong> 如果你是著作权人、授课教师或相关当事人，认为某份资料侵犯合法权益，或文档中误含个人隐私信息，请通过以下非公开途径联系维护团队处理下架：</div>
    <ul>
      <li><strong>首选非公开渠道（GitHub 私有安全与合规通道）</strong>：通过主站仓库的 <a href="https://github.com/HIT-Fireworks/fireworks-notes-society/security/advisories/new" target="_blank" rel="noopener noreferrer">GitHub 私有反馈（Security Advisory）</a> 提交，内容仅项目维护者可见，不会向公众展示你的联系方式或证明材料。</li>
      <li><strong>组织联系入口</strong>：也可通过 <a href="https://github.com/HIT-Fireworks" target="_blank" rel="noopener noreferrer">HIT-Fireworks GitHub 组织主页</a> 联系当前仓库管理员。</li>
    </ul>
    <h3>建议提供的信息（加快核实与处理）</h3>
    <ol>
      <li><strong>定位信息</strong>：涉及文件的站内定位链接（可点文件行右侧「复制定位链接」获取）或所属资料仓名称、文件路径与课号。</li>
      <li><strong>具体诉求</strong>：说明希望移除整份文件、抹除特定隐私页码，或更正署名与来源说明。</li>
      <li><strong>权属/情况简述</strong>：简要说明与该资料的关系及联系回执方式（仅用于同步处理结果）。</li>
    </ol>
    <p>收到有效通知后，我们会在核实范围内及时移除对应资料仓中的争议文件并刷新站点快照，同时保持处理记录可追溯。</p>
  </section>
</main>

<style scoped>
.privacy-clear-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
}
.privacy-status {
  font-size: 14px;
  color: var(--vp-c-brand-1);
  font-weight: 500;
}
</style>
