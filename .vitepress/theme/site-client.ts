import { createApp } from "vue";
import CourseQuickSearch from "./components/CourseQuickSearch.vue";
import { initVPNavMpa } from "./vp-nav-mpa";
import {
  clearAllLocalPreferences,
  clearRememberedPlan,
  consumeArrival,
  courseFromPath,
  detailHref,
  feedbackHref,
  openCatalog,
  openRememberedPlan,
  readRememberedPlan,
  type RememberedPlan,
} from "./course-location";
import { loadCourseCatalog, loadCoursePlan } from "./course-catalog-client";

type QuickSearchHandle = {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
};

let quickSearchHandle: QuickSearchHandle | undefined;
function ensureQuickSearch(): QuickSearchHandle {
  if (quickSearchHandle) return quickSearchHandle;
  const host = document.createElement("div");
  host.id = "fw-quick-search-root";
  document.body.appendChild(host);
  quickSearchHandle = createApp(CourseQuickSearch).mount(host) as unknown as QuickSearchHandle;
  return quickSearchHandle;
}

initVPNavMpa({
  onOpenSearch: () => ensureQuickSearch().open(),
  isSearchOpen: () => quickSearchHandle?.isOpen() ?? false,
});

function formatRememberedPlanTitle(plan: RememberedPlan): string {
  const cohort = plan.sourceKind === "execution"
    ? (plan.identity ? `${plan.identity} 级` : "执行计划")
    : (plan.identity || "培养方案");
  const major = [plan.majorName, plan.programType].filter(Boolean).join(" · ");
  return `${cohort} · ${major}`;
}

function readableTerm(term: string): string {
  return term
    .replace("第一学年", "大一 · ")
    .replace("第二学年", "大二 · ")
    .replace("第三学年", "大三 · ")
    .replace("第四学年", "大四 · ")
    .replace("第五学年", "大五 · ")
    .replace("秋季", "秋")
    .replace("春季", "春")
    .replace("夏季", "夏");
}

// 1. Course Detail page enhancements
const code = courseFromPath(location.pathname);
const back = document.querySelector<HTMLButtonElement>("[data-return-list]");
if (back && code) {
  const path = detailHref(code);
  if (location.pathname !== path || location.search) history.replaceState(null, "", path + location.hash);
  if (consumeArrival()?.back) history.replaceState({ ...history.state, fromCatalog: true }, "");
  if (history.state?.fromCatalog) {
    back.hidden = false;
    back.onclick = () => history.back();
  }
  const share = document.querySelector<HTMLButtonElement>("[data-copy-course]");
  if (share) {
    share.onclick = async () => {
      const href = new URL(path, location.origin).href;
      try {
        await navigator.clipboard.writeText(href);
        share.textContent = "已复制课程链接";
      } catch { window.prompt("复制课程链接", href); }
    };
  }
}

function initCourseDetail() {
  const shell = document.querySelector<HTMLElement>(".course-detail-shell");
  if (!shell) return;

  // Sticky TOC active section tracking
  const sectionIds = Array.from(shell.querySelectorAll<HTMLElement>(".detail-section[id]")).map((el) => el.id);
  const tocLinks = Array.from(shell.querySelectorAll<HTMLAnchorElement>("[data-toc-link]"));
  const setActiveToc = (activeId: string) => {
    for (const link of tocLinks) {
      if (link.dataset.tocLink === activeId) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    }
  };
  if (sectionIds.length) {
    setActiveToc(sectionIds[0]);
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible[0]?.target.id) setActiveToc(visible[0].target.id);
        },
        { rootMargin: "-120px 0px -55% 0px", threshold: 0 },
      );
      for (const id of sectionIds) {
        const section = document.getElementById(id);
        if (section) observer.observe(section);
      }
    }
  }

  // Smart offerings & remembered plan card
  const table = shell.querySelector<HTMLTableElement>("[data-offerings-table]");
  const tbody = table?.tBodies[0];
  const allRows = tbody ? Array.from(tbody.rows) : [];
  const cellText = (row: HTMLTableRowElement, index: number) => row.cells[index]?.textContent?.trim() ?? "";
  const remembered = readRememberedPlan();

  if (remembered) {
    const matchedRows = allRows.filter((row) => row.dataset.p === remembered.id);
    const planCard = shell.querySelector<HTMLElement>("[data-current-plan-card]");
    const planTitle = shell.querySelector<HTMLElement>("[data-current-plan-title]");
    const planRowsEl = shell.querySelector<HTMLElement>("[data-current-plan-rows]");
    const backPlanBtn = shell.querySelector<HTMLButtonElement>("[data-open-remembered-plan]");
    const mismatchNote = shell.querySelector<HTMLElement>("[data-plan-mismatch-note]");

    if (matchedRows.length && planCard && planTitle && planRowsEl && table) {
      planTitle.textContent = formatRememberedPlanTitle(remembered);
      const renderCards = (byOccurrence?: Map<string, { credit?: number; totalHours?: number; courseNature?: string; assessmentMethod?: string }>) => {
        planRowsEl.replaceChildren(
          ...matchedRows.map((row) => {
            row.dataset.isMyPlan = "true";
            const exact = byOccurrence?.get(row.dataset.o ?? "");
            const credit = exact?.credit !== undefined ? `${exact.credit} 学分` : table.dataset.defaultCredit ? `${table.dataset.defaultCredit} 学分` : "见计划详情";
            const hours = exact?.totalHours !== undefined ? `${exact.totalHours} 学时` : table.dataset.defaultHours ? `${table.dataset.defaultHours} 学时` : "见计划详情";
            const nature = exact?.courseNature || table.dataset.defaultNature || "见计划详情";
            const assessment = exact?.assessmentMethod || table.dataset.defaultAssessment || "见计划详情";
            const wrap = document.createElement("div");
            wrap.className = "plan-match-row";
            const cells: Array<[string, string]> = [
              ["推荐学期", cellText(row, 5) || "未标注"],
              ["学分", credit],
              ["总学时", hours],
              ["课程性质", nature],
              ["考核方式", assessment],
              ["安排来源", cellText(row, 4) || "未标注"],
            ];
            for (const [label, value] of cells) {
              const cell = document.createElement("div");
              cell.className = "plan-match-cell";
              const k = document.createElement("span");
              k.textContent = label;
              const v = document.createElement("strong");
              v.textContent = value;
              cell.append(k, v);
              wrap.append(cell);
            }
            return wrap;
          }),
        );
      };
      renderCards();
      planCard.hidden = false;
      if (backPlanBtn) backPlanBtn.onclick = () => openRememberedPlan(remembered);
      void loadCourseCatalog().then(async (catalog) => {
        const planFile = catalog.planFiles[remembered.id];
        if (!planFile) return;
        const records = await loadCoursePlan(remembered.id, planFile);
        const byOccurrence = new Map(
          records.occurrences.map((occ) => [occ.id, occ]),
        );
        renderCards(byOccurrence);
      }).catch(() => { /* keep initial summary values */ });
      // Pin matched rows to top of table body
      if (tbody) {
        for (const row of [...matchedRows].reverse()) tbody.prepend(row);
      }
      const unionHint = shell.querySelector<HTMLElement>("[data-school-union-hint]");
      if (unionHint) unionHint.textContent = "以上卡片为全校各教学计划的汇总范围，你当前计划的具体安排请以顶部高亮卡片为准。";
    } else if (mismatchNote) {
      mismatchNote.textContent = `当前已选计划（${formatRememberedPlanTitle(remembered)}）未排此课，以下展示全校汇总信息。`;
      mismatchNote.hidden = false;
    }
  }

  // Filter & collapse offerings rows
  const controls = shell.querySelector<HTMLElement>("[data-offerings-controls]");
  if (controls && tbody && allRows.length) {
    const orderedRows = Array.from(tbody.rows);
    const rowMeta = orderedRows.map((row) => ({
      row,
      cohort: cellText(row, 1),
      school: cellText(row, 2),
      searchText: `${cellText(row, 3)} ${cellText(row, 2)}`.toLowerCase(),
    }));
    const cohortSel = controls.querySelector<HTMLSelectElement>("[data-filter-cohort]");
    const schoolSel = controls.querySelector<HTMLSelectElement>("[data-filter-school]");
    const majorInput = controls.querySelector<HTMLInputElement>("[data-filter-major]");
    const countEl = controls.querySelector<HTMLElement>("[data-offerings-count]");
    const resetBtn = controls.querySelector<HTMLButtonElement>("[data-filter-reset]");
    const moreWrap = shell.querySelector<HTMLElement>("[data-offerings-more-wrap]");
    const moreBtn = shell.querySelector<HTMLButtonElement>("[data-offerings-more]");

    if (cohortSel && cohortSel.options.length <= 1) {
      const cohorts = Array.from(new Set(rowMeta.map((m) => m.cohort).filter(Boolean))).sort((a, b) => b.localeCompare(a, "zh-CN"));
      for (const value of cohorts) cohortSel.add(new Option(value, value));
    }
    if (schoolSel && schoolSel.options.length <= 1) {
      const schools = Array.from(new Set(rowMeta.map((m) => m.school).filter(Boolean))).sort((a, b) => a.localeCompare(b, "zh-CN"));
      for (const value of schools) schoolSel.add(new Option(value, value));
    }

    let expanded = false;
    const collapsedCap = 12;

    const applyFilter = () => {
      const cohort = cohortSel?.value ?? "";
      const school = schoolSel?.value ?? "";
      const q = (majorInput?.value ?? "").trim().toLowerCase();
      const active = Boolean(cohort || school || q);
      const matched: HTMLTableRowElement[] = [];
      for (const entry of rowMeta) {
        const hit =
          (!cohort || entry.cohort === cohort) &&
          (!school || entry.school === school) &&
          (!q || entry.searchText.includes(q));
        if (hit) matched.push(entry.row);
        entry.row.hidden = true;
      }
      const limit = expanded || matched.length <= 20 ? matched.length : collapsedCap;
      for (let i = 0; i < limit; i++) matched[i].hidden = false;
      const remaining = matched.length - limit;
      if (countEl) {
        countEl.textContent = active
          ? `匹配 ${matched.length} / ${orderedRows.length} 条`
          : remaining > 0
            ? `已显示前 ${limit} 条，共 ${orderedRows.length} 条`
            : `共 ${orderedRows.length} 条`;
      }
      if (resetBtn) resetBtn.hidden = !active;
      if (moreWrap && moreBtn) {
        moreWrap.hidden = remaining <= 0;
        if (remaining > 0) moreBtn.textContent = `展开其余 ${remaining} 条安排`;
      }
    };

    cohortSel?.addEventListener("change", () => { expanded = false; applyFilter(); });
    schoolSel?.addEventListener("change", () => { expanded = false; applyFilter(); });
    majorInput?.addEventListener("input", () => { expanded = false; applyFilter(); });
    resetBtn?.addEventListener("click", () => {
      if (cohortSel) cohortSel.value = "";
      if (schoolSel) schoolSel.value = "";
      if (majorInput) majorInput.value = "";
      expanded = false;
      applyFilter();
    });
    moreBtn?.addEventListener("click", () => { expanded = true; applyFilter(); });
    applyFilter();
  }
}
initCourseDetail();

// 2. Returning student home shortcut
const resumeWrap = document.querySelector<HTMLElement>("[data-home-resume]");
if (resumeWrap) {
  const saved = readRememberedPlan();
  if (saved) {
    const title = formatRememberedPlanTitle(saved);
    const termSuffix = saved.term && saved.term !== "all" ? ` · ${readableTerm(saved.term)}` : "";
    const goBtn = resumeWrap.querySelector<HTMLButtonElement>("[data-home-resume-open]");
    const labelEl = resumeWrap.querySelector<HTMLElement>("[data-home-resume-label]");
    const clearBtn = resumeWrap.querySelector<HTMLButtonElement>("[data-home-resume-clear]");
    if (labelEl) labelEl.textContent = `继续查看：${title}${termSuffix}`;
    if (goBtn) goBtn.onclick = () => openRememberedPlan(saved);
    if (clearBtn) {
      clearBtn.onclick = () => {
        clearRememberedPlan();
        resumeWrap.hidden = true;
      };
    }
    resumeWrap.hidden = false;
  }
}

// 3. Updates page category filters & RSS copy
const updatesFilter = document.querySelector<HTMLElement>("[data-updates-filter]");
if (updatesFilter) {
  const buttons = Array.from(updatesFilter.querySelectorAll<HTMLButtonElement>("[data-filter-kind]"));
  const items = Array.from(document.querySelectorAll<HTMLElement>("[data-update-kind]"));
  const status = document.querySelector<HTMLElement>("[data-updates-count]");
  const setKind = (kind: string) => {
    let shown = 0;
    for (const btn of buttons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.filterKind === kind));
    }
    for (const item of items) {
      const visible = kind === "all" || item.dataset.updateKind === kind;
      item.hidden = !visible;
      if (visible) shown++;
    }
    if (status) status.textContent = `当前显示 ${shown} 条更新记录`;
  };
  for (const btn of buttons) {
    btn.addEventListener("click", () => setKind(btn.dataset.filterKind ?? "all"));
  }
}
const copyRssBtn = document.querySelector<HTMLButtonElement>("[data-copy-rss]");
if (copyRssBtn) {
  copyRssBtn.addEventListener("click", async () => {
    const feedUrl = new URL("/feed.xml", location.origin).href;
    try {
      await navigator.clipboard.writeText(feedUrl);
      copyRssBtn.textContent = "已复制 RSS 地址";
    } catch { window.prompt("复制 RSS 订阅地址", feedUrl); }
  });
}

// 4. Privacy page local preference clear
const clearPrefsBtn = document.querySelector<HTMLButtonElement>("[data-clear-preferences]");
if (clearPrefsBtn) {
  clearPrefsBtn.addEventListener("click", () => {
    clearAllLocalPreferences();
    const status = document.querySelector<HTMLElement>("[data-clear-preferences-status]");
    if (status) status.textContent = "已清除本机保存的教学计划与导航偏好记录。";
  });
}

// 5. 404 page helper
const missing = document.querySelector<HTMLInputElement>("#missing-page input[type=search]");
if (missing) {
  missing.value = code;
  const feedback = document.querySelector<HTMLAnchorElement>("#report-missing");
  const update = () => { if (feedback) feedback.href = feedbackHref(undefined, missing.value.trim()); };
  update();
  missing.addEventListener("input", update);
  if (code && location.pathname.endsWith("/")) {
    void loadCourseCatalog().then(({ courses }) => {
      if (courses.some((c) => c.code === code)) location.replace(detailHref(code));
    }).catch(() => { missing.setCustomValidity("暂时无法核对目录，请检查网络"); missing.addEventListener("input", () => missing.setCustomValidity(""), { once: true }); });
  }
}

// 6. Global search forms & quick catalog triggers
for (const form of document.querySelectorAll<HTMLFormElement>('form[role="search"][action="/courses/"]')) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    openCatalog(form.querySelector<HTMLInputElement>('input[type="search"]')!.value.trim());
  });
}
for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-open-plan]")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openCatalog("", true);
  });
}
for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-search-keyword]")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openCatalog(link.dataset.searchKeyword ?? "");
  });
}
