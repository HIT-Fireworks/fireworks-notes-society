import { afterEach, describe, expect, it, vi } from "vitest";
import { initVPNavMpa, isNavHrefActive } from "../../.vitepress/theme/vp-nav-mpa";

function renderNativeVPNav(): HTMLElement {
  document.body.innerHTML = `
    <header class="VPNav">
      <div class="VPNavBar home top">
        <div class="wrapper">
          <div class="container">
            <div class="title">
              <div class="VPNavBarTitle">
                <a class="title" href="/">
                  <img class="VPImage logo" src="/logo.png" alt="" />
                  <span>薪火笔记社</span>
                </a>
              </div>
            </div>
            <div class="content">
              <div class="content-body">
                <div class="VPNavBarSearch search">
                  <div id="local-search">
                    <button type="button" class="DocSearch DocSearch-Button" aria-label="Search">
                      <span class="DocSearch-Button-Placeholder">Search</span>
                    </button>
                  </div>
                </div>
                <nav class="VPNavBarMenu menu">
                  <a class="VPLink link VPNavBarMenuLink" href="/"><span>主页</span></a>
                  <a class="VPLink link VPNavBarMenuLink" href="/courses/"><span>课程中心</span></a>
                  <a class="VPLink link VPNavBarMenuLink" href="/lessons"><span>笔记</span></a>
                  <a class="VPLink link VPNavBarMenuLink" href="/friends"><span>友站和其他资源</span></a>
                </nav>
                <div class="VPNavBarAppearance appearance">
                  <button class="VPSwitch VPSwitchAppearance" type="button" role="switch" aria-checked="false" title="切换到深色模式">
                    <span class="check"><span class="icon"><span class="vpi-sun sun"></span><span class="vpi-moon moon"></span></span></span>
                  </button>
                </div>
                <div class="VPSocialLinks VPNavBarSocialLinks social-links">
                  <a class="VPSocialLink" href="https://github.com/HIT-Fireworks/fireworks-notes-society" aria-label="github">
                    <span class="vpi-social-github"></span>
                  </a>
                </div>
                <div class="VPFlyout VPNavBarExtra extra">
                  <button type="button" class="button" aria-haspopup="true" aria-expanded="false" aria-label="extra navigation"></button>
                  <div class="menu">
                    <div class="group">
                      <div class="item appearance">
                        <p class="label">深色模式</p>
                        <div class="appearance-action">
                          <button class="VPSwitch VPSwitchAppearance" type="button" role="switch" aria-checked="false"></button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <button type="button" class="VPNavBarHamburger hamburger" aria-label="mobile navigation" aria-expanded="false" aria-controls="VPNavScreen">
                  <span class="container"><span class="top"></span><span class="middle"></span><span class="bottom"></span></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  `;
  return document.querySelector(".VPNav") as HTMLElement;
}

let cleanup: (() => void) | undefined;
const originalMatchMedia = window.matchMedia;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.innerHTML = "";
  document.body.style.overflow = "";
  document.documentElement.classList.remove("dark");
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  vi.restoreAllMocks();
});

describe("原生 VPNav MPA 交互绑定", () => {
  it("cleanUrls / 无尾斜杠 / 子路径导航高亮准确且不误伤相似前缀", () => {
    expect(isNavHrefActive("/", "/")).toBe(true);
    expect(isNavHrefActive("/index.html", "/")).toBe(true);
    expect(isNavHrefActive("/courses", "/courses/")).toBe(true);
    expect(isNavHrefActive("/courses/22MA15001", "/courses/")).toBe(true);
    expect(isNavHrefActive("/courses-extra", "/courses/")).toBe(false);
    expect(isNavHrefActive("/lessons/", "/lessons")).toBe(true);
    expect(isNavHrefActive("/friends", "/friends")).toBe(true);
    expect(isNavHrefActive("/courses/22MA15001", "/")).toBe(false);

    window.history.replaceState(null, "", "/courses/22MA15001");
    renderNativeVPNav();
    cleanup = initVPNavMpa();

    const coursesLink = document.querySelector('a.VPNavBarMenuLink[href="/courses/"]')!;
    const homeLink = document.querySelector('a.VPNavBarMenuLink[href="/"]')!;
    expect(coursesLink.classList.contains("active")).toBe(true);
    expect(coursesLink.getAttribute("aria-current")).toBe("page");
    expect(homeLink.classList.contains("active")).toBe(false);
    expect(homeLink.getAttribute("aria-current")).toBeNull();
  });

  it("点击原生搜索按钮或按 Ctrl+K / 斜杠弹出课程快捷搜索框", () => {
    renderNativeVPNav();
    let openCount = 0;
    let open = false;
    cleanup = initVPNavMpa({
      onOpenSearch: () => {
        openCount++;
        open = true;
      },
      isSearchOpen: () => open,
    });

    document.querySelector<HTMLButtonElement>(".DocSearch-Button")!.click();
    expect(openCount).toBe(1);

    open = false;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(openCount).toBe(2);

    open = false;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }));
    expect(openCount).toBe(3);
  });

  it("点击原生 VPSwitchAppearance 切换深浅色、持久化 localStorage 并触发 view-transition 动画", async () => {
    renderNativeVPNav();
    const animateSpy = vi.fn();
    document.documentElement.animate = animateSpy as unknown as typeof document.documentElement.animate;
    const startViewTransitionSpy = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve() };
    });
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: startViewTransitionSpy,
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });

    cleanup = initVPNavMpa();
    const switchBtn = document.querySelector<HTMLButtonElement>(".VPNavBarAppearance .VPSwitchAppearance")!;
    switchBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 1200, clientY: 32 }));
    await Promise.resolve();
    await Promise.resolve();

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("vitepress-theme-appearance")).toBe("dark");
    expect(switchBtn.getAttribute("aria-checked")).toBe("true");
    expect(startViewTransitionSpy).toHaveBeenCalledTimes(1);
    expect(animateSpy).toHaveBeenCalledTimes(1);

    // Toggle back to light
    switchBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 1200, clientY: 32 }));
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("vitepress-theme-appearance")).toBe("light");
    expect(switchBtn.getAttribute("aria-checked")).toBe("false");
  });

  it("补齐 SSR 缺失的 VPNavBar home 与 top 状态类", () => {
    renderNativeVPNav();
    const navBar = document.querySelector<HTMLElement>(".VPNavBar")!;
    navBar.classList.remove("home", "top");
    const content = document.createElement("div");
    content.className = "VPContent is-home";
    document.body.appendChild(content);

    cleanup = initVPNavMpa();
    expect(navBar.classList.contains("home")).toBe(true);
    expect(navBar.classList.contains("top")).toBe(true);
  });

  it("移动端汉堡按钮展开/收起 VPNavScreen、同步路径高亮并在 Esc 或窗口拉宽时自动复位", () => {
    window.history.replaceState(null, "", "/lessons");
    renderNativeVPNav();
    let mediaListener: ((event: MediaQueryListEvent) => void) | undefined;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => {
          if (query === "(min-width: 768px)") mediaListener = fn;
        },
        removeEventListener: vi.fn(),
      })),
    });

    cleanup = initVPNavMpa();
    const hamburger = document.querySelector<HTMLButtonElement>(".VPNavBarHamburger")!;
    const navBar = document.querySelector<HTMLElement>(".VPNavBar")!;

    expect(hamburger.getAttribute("aria-expanded")).toBe("false");
    hamburger.click();
    expect(hamburger.getAttribute("aria-expanded")).toBe("true");
    expect(hamburger.classList.contains("active")).toBe(true);
    expect(navBar.classList.contains("screen-open")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");

    const screen = document.getElementById("VPNavScreen")!;
    expect(screen).toBeTruthy();
    expect(screen.hidden).toBe(false);
    const mobileLinks = Array.from(screen.querySelectorAll("a.VPNavScreenMenuLink")).map((a) => a.textContent?.trim());
    expect(mobileLinks).toEqual(["主页", "课程中心", "笔记", "友站和其他资源"]);
    expect(screen.querySelector('a.VPNavScreenMenuLink[href="/lessons"]')!.classList.contains("active")).toBe(true);
    expect(screen.querySelector("button.VPSwitchAppearance")).toBeTruthy();

    // Press Escape to close
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(hamburger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.hidden).toBe(true);
    expect(document.body.style.overflow).toBe("");

    // Re-open and widen viewport >= 768px -> auto reset
    hamburger.click();
    expect(screen.hidden).toBe(false);
    mediaListener?.({ matches: true } as MediaQueryListEvent);
    expect(hamburger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.hidden).toBe(true);
  });
});
