import { createSSRApp } from "vue";
import SiteHeader from "./components/SiteHeader.vue";
import { consumeArrival, courseFromPath, detailHref, feedbackHref, openCatalog } from "./course-location";
import { loadCourseCatalog } from "./course-catalog-client";

const header = document.getElementById("site-navigation");
if (header) createSSRApp(SiteHeader).mount(header);
const code = courseFromPath(location.pathname);
const back = document.querySelector<HTMLButtonElement>("[data-return-list]");
if (back && code) {
  const path = detailHref(code);
  if (location.pathname !== path || location.search || location.hash) history.replaceState(null, "", path);
  if (consumeArrival()?.back) history.replaceState({ ...history.state, fromCatalog: true }, "");
  if (history.state?.fromCatalog) {
    back.hidden = false;
    back.onclick = () => history.back();
  }
  const share = document.querySelector<HTMLButtonElement>("[data-copy-course]")!;
  share.onclick = async () => {
    const href = new URL(path, location.origin).href;
    try {
      await navigator.clipboard.writeText(href);
      share.textContent = "已复制课程链接";
    } catch { window.prompt("复制课程链接", href); }
  };
}
const missing = document.querySelector<HTMLInputElement>("#missing-page input[type=search]");
if (missing) {
  missing.value = code;
  const feedback = document.querySelector<HTMLAnchorElement>("#report-missing")!;
  const update = () => feedback.href = feedbackHref(undefined, missing.value.trim());
  update();
  missing.addEventListener("input", update);
  if (code && location.pathname.endsWith("/")) {
    void loadCourseCatalog().then(({ courses }) => {
      if (courses.some((c) => c.code === code)) location.replace(detailHref(code));
    }).catch(() => { missing.setCustomValidity("暂时无法核对目录，请检查网络"); missing.addEventListener("input", () => missing.setCustomValidity(""), { once: true }); });
  }
}
for (const form of document.querySelectorAll<HTMLFormElement>('form[role="search"][action="/courses/"]')) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    openCatalog(form.querySelector<HTMLInputElement>('input[type="search"]')!.value.trim());
  });
}
document.querySelector("[data-open-plan]")?.addEventListener("click", (event) => {
  event.preventDefault();
  openCatalog("", true);
});
