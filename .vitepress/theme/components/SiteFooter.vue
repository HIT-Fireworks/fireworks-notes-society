<template>
  <footer class="fw-footer" aria-label="站点页脚">
    <div class="fw-footer-inner">
      <div class="fw-footer-brand">
        <a href="/" class="fw-footer-logo">
          <img src="/logo.png" alt="" width="28" height="28" />
          <span>薪火笔记社</span>
        </a>
        <p class="fw-footer-tagline">面向哈尔滨工业大学同学的开源课程目录、教学计划与学习资料平台。</p>
      </div>
      <nav class="fw-footer-links" aria-label="页脚导航">
        <div>
          <h3>找课与资料</h3>
          <ul>
            <li><a href="/courses/">课程中心</a></li>
            <li><a href="/lessons/">全部资料</a></li>
            <li><a href="/updates/">近期更新</a></li>
            <li><a href="/feed.xml">RSS 订阅</a></li>
          </ul>
        </div>
        <div>
          <h3>参与与帮助</h3>
          <ul>
            <li><a href="/contribute/">投稿指南</a></li>
            <li><a href="/help/">常见问题</a></li>
            <li><a href="/friends/">友站链接</a></li>
            <li><a href="https://github.com/HIT-Fireworks/fireworks-notes-society" target="_blank" rel="noopener noreferrer">GitHub 开源仓库</a></li>
          </ul>
        </div>
        <div>
          <h3>关于与合规</h3>
          <ul>
            <li><a href="/about/">关于薪火笔记社</a></li>
            <li><a href="/privacy/">隐私与数据说明</a></li>
            <li><a href="/privacy/#copyright">版权与下架反馈</a></li>
          </ul>
        </div>
      </nav>
    </div>
    <div class="fw-footer-legal">
      <p>网站代码遵循 MPL-2.0 协议开源 · 原创笔记与文档遵循 CC BY-NC-SA 4.0 协议 · 电子教材均来源于公开共享平台，仅限个人学习研究，严禁商用。</p>
      <p class="fw-footer-copy">© 2024–2026 薪火笔记社（HIT-Fireworks）</p>
    </div>
  </footer>
</template>

<style scoped>
.fw-footer {
  margin-top: 48px;
  border-top: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.7;
}
.fw-footer-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 36px 24px 28px;
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(0, 2fr);
  gap: 32px;
}
.fw-footer-logo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--vp-c-text-1);
  font-size: 16px;
  font-weight: 650;
  text-decoration: none;
}
.fw-footer-tagline {
  margin: 10px 0 0;
  max-width: 300px;
  font-size: 13.5px;
  color: var(--vp-c-text-2);
}
.fw-footer-links {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}
.fw-footer-links h3 {
  margin: 0 0 10px;
  font-size: 13px;
  font-weight: 650;
  color: var(--vp-c-text-1);
}
.fw-footer-links ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}
.fw-footer-links a {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  color: var(--vp-c-text-2);
  text-decoration: none;
}
.fw-footer-links a:hover {
  color: var(--vp-c-brand-1);
}
.fw-footer-legal {
  max-width: 1200px;
  margin: 0 auto;
  padding: 16px 24px 28px;
  border-top: 1px solid var(--vp-c-divider);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 20px;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}
.fw-footer-legal p {
  margin: 0;
}
.fw-footer-copy {
  white-space: nowrap;
}
@media (max-width: 760px) {
  .fw-footer-inner {
    grid-template-columns: 1fr;
    padding: 28px 18px 20px;
    gap: 24px;
  }
  .fw-footer-links {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .fw-footer-links a {
    min-height: 44px;
  }
  .fw-footer-legal {
    padding: 14px 18px 24px;
  }
}
</style>
