const APPEARANCE_KEY = "vitepress-theme-appearance";
const MOBILE_BREAKPOINT_QUERY = "(min-width: 768px)";

export interface VPNavMpaOptions {
  root?: Document | HTMLElement;
  onOpenSearch?: () => void;
  isSearchOpen?: () => boolean;
  lightModeSwitchTitle?: string;
  darkModeSwitchTitle?: string;
}

export function normalizeNavPath(raw: string): string {
  const withoutQueryOrHash = raw.split(/[?#]/, 1)[0] || "/";
  const normalized = withoutQueryOrHash
    .replace(/\/index\.html$/i, "/")
    .replace(/\.html$/i, "")
    .replace(/\/+$/, "");
  return normalized || "/";
}

export function isNavHrefActive(pathname: string, href: string): boolean {
  if (!href || /^(?:https?:)?\/\//i.test(href) || href.startsWith("mailto:") || href.startsWith("#")) {
    return false;
  }
  const current = normalizeNavPath(pathname);
  const target = normalizeNavPath(href);
  if (target === "/") return current === "/";
  return current === target || current.startsWith(`${target}/`);
}

export function syncNavActiveLinks(navRoot: ParentNode, pathname = location.pathname): void {
  const links = navRoot.querySelectorAll<HTMLAnchorElement>(
    "a.VPNavBarMenuLink, a.VPNavScreenMenuLink",
  );
  for (const link of links) {
    const href = link.getAttribute("href") ?? "";
    const active = isNavHrefActive(pathname, href);
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function syncAppearanceButtons(
  navRoot: ParentNode,
  isDark: boolean,
  lightTitle: string,
  darkTitle: string,
): void {
  const buttons = navRoot.querySelectorAll<HTMLButtonElement>("button.VPSwitchAppearance");
  const title = isDark ? lightTitle : darkTitle;
  for (const button of buttons) {
    button.setAttribute("aria-checked", String(isDark));
    button.setAttribute("title", title);
  }
}

function canRunViewTransition(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  );
}

export async function toggleAppearanceWithTransition(
  navRoot: ParentNode,
  event?: MouseEvent,
  trigger?: HTMLElement | null,
  lightTitle = "切换到浅色模式",
  darkTitle = "切换到深色模式",
): Promise<boolean> {
  const applyToggle = () => {
    const nextDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem(APPEARANCE_KEY, nextDark ? "dark" : "light");
    } catch {
      /* ignore storage errors */
    }
    syncAppearanceButtons(navRoot, nextDark, lightTitle, darkTitle);
    return nextDark;
  };

  if (!canRunViewTransition()) {
    return applyToggle();
  }

  let x = event?.clientX ?? 0;
  let y = event?.clientY ?? 0;
  if (x === 0 && y === 0 && trigger) {
    const rect = trigger.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  }

  const clipPath = [
    `circle(0px at ${x}px ${y}px)`,
    `circle(${Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    )}px at ${x}px ${y}px)`,
  ];

  let nextDark = document.documentElement.classList.contains("dark");
  const transition = document.startViewTransition(() => {
    nextDark = applyToggle();
  });
  try {
    await transition.ready;
    document.documentElement.animate(
      { clipPath: nextDark ? [...clipPath].reverse() : clipPath },
      {
        duration: 300,
        easing: "ease-in",
        pseudoElement: `::view-transition-${nextDark ? "old" : "new"}(root)`,
      },
    );
  } catch {
    /* animation skipped or unsupported in test env */
  }
  return nextDark;
}

function ensureNavScreen(vpNav: HTMLElement): HTMLElement {
  const existing = vpNav.querySelector<HTMLElement>("#VPNavScreen, .VPNavScreen");
  if (existing) {
    if (!existing.id) existing.id = "VPNavScreen";
    return existing;
  }

  const screen = document.createElement("div");
  screen.id = "VPNavScreen";
  screen.className = "VPNavScreen";
  screen.setAttribute("data-vp-mpa-screen", "true");
  screen.hidden = true;

  const container = document.createElement("div");
  container.className = "container";

  const menu = document.createElement("nav");
  menu.className = "VPNavScreenMenu menu";
  menu.setAttribute("aria-label", "主导航");
  const desktopLinks = vpNav.querySelectorAll<HTMLAnchorElement>(".VPNavBarMenu a.VPNavBarMenuLink");
  for (const source of desktopLinks) {
    const link = document.createElement("a");
    link.className = "VPLink link VPNavScreenMenuLink";
    const href = source.getAttribute("href");
    if (href !== null) link.setAttribute("href", href);
    const target = source.getAttribute("target");
    if (target) link.setAttribute("target", target);
    const rel = source.getAttribute("rel");
    if (rel) link.setAttribute("rel", rel);
    const span = document.createElement("span");
    span.textContent = source.textContent?.trim() ?? "";
    link.appendChild(span);
    menu.appendChild(link);
  }
  container.appendChild(menu);

  const sourceSwitch = vpNav.querySelector<HTMLButtonElement>(".VPNavBarAppearance button.VPSwitchAppearance, button.VPSwitchAppearance");
  if (sourceSwitch) {
    const appearance = document.createElement("div");
    appearance.className = "VPNavScreenAppearance appearance";
    const label = document.createElement("p");
    label.className = "text";
    const extraLabel = vpNav.querySelector<HTMLElement>(".VPNavBarExtra .item.appearance .label")?.textContent?.trim();
    label.textContent = extraLabel || "深色模式";
    const clonedSwitch = sourceSwitch.cloneNode(true) as HTMLButtonElement;
    appearance.append(label, clonedSwitch);
    container.appendChild(appearance);
  }

  const sourceSocial = vpNav.querySelector<HTMLElement>(".VPNavBarSocialLinks.VPSocialLinks, .VPNavBarSocialLinks .VPSocialLinks, .VPNavBarExtra .VPSocialLinks");
  if (sourceSocial) {
    const socialWrap = document.createElement("div");
    socialWrap.className = "VPNavScreenSocialLinks social-links";
    const clonedSocial = sourceSocial.cloneNode(true) as HTMLElement;
    clonedSocial.classList.remove("VPNavBarSocialLinks", "social-links");
    socialWrap.appendChild(clonedSocial);
    container.appendChild(socialWrap);
  }

  screen.appendChild(container);
  vpNav.appendChild(screen);
  return screen;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

export function initVPNavMpa(options: VPNavMpaOptions = {}): () => void {
  const root = options.root ?? document;
  const vpNav = root.querySelector<HTMLElement>(".VPNav");
  const lightTitle = options.lightModeSwitchTitle ?? "切换到浅色模式";
  const darkTitle = options.darkModeSwitchTitle ?? "切换到深色模式";
  const cleanups: Array<() => void> = [];

  let screenOpen = false;
  let savedBodyOverflow: string | null = null;
  let screenEl: HTMLElement | null = null;

  const navBar = vpNav?.querySelector<HTMLElement>(".VPNavBar") ?? null;
  const hamburger = vpNav?.querySelector<HTMLButtonElement>("button.VPNavBarHamburger") ?? null;
  const extraFlyout = vpNav?.querySelector<HTMLElement>(".VPNavBarExtra") ?? null;
  const extraButton = extraFlyout?.querySelector<HTMLButtonElement>("button.button") ?? null;

  const setExtraOpen = (open: boolean) => {
    if (extraButton) extraButton.setAttribute("aria-expanded", String(open));
  };

  const setScreenOpen = (nextOpen: boolean, restoreFocus = false) => {
    if (!vpNav || !hamburger) return;
    if (nextOpen) {
      screenEl = ensureNavScreen(vpNav);
      syncNavActiveLinks(vpNav, window.location.pathname);
      syncAppearanceButtons(
        vpNav,
        document.documentElement.classList.contains("dark"),
        lightTitle,
        darkTitle,
      );
    }
    screenOpen = nextOpen;
    hamburger.classList.toggle("active", nextOpen);
    hamburger.setAttribute("aria-expanded", String(nextOpen));
    navBar?.classList.toggle("screen-open", nextOpen);
    if (screenEl) {
      screenEl.hidden = !nextOpen;
      screenEl.classList.toggle("open", nextOpen);
    }
    if (nextOpen) {
      if (savedBodyOverflow === null) {
        savedBodyOverflow = document.body.style.overflow;
      }
      document.body.style.overflow = "hidden";
    } else if (savedBodyOverflow !== null) {
      document.body.style.overflow = savedBodyOverflow;
      savedBodyOverflow = null;
    }
    if (!nextOpen && restoreFocus) {
      hamburger.focus();
    }
  };

  const openSearch = () => {
    if (screenOpen) setScreenOpen(false);
    setExtraOpen(false);
    options.onOpenSearch?.();
  };

  if (vpNav) {
    syncNavActiveLinks(vpNav, window.location.pathname);
    syncAppearanceButtons(
      vpNav,
      document.documentElement.classList.contains("dark"),
      lightTitle,
      darkTitle,
    );

    const onNavClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const searchBtn = target.closest<HTMLButtonElement>(".VPNavBarSearch button");
      if (searchBtn) {
        event.preventDefault();
        event.stopPropagation();
        openSearch();
        return;
      }

      const appearanceBtn = target.closest<HTMLButtonElement>("button.VPSwitchAppearance");
      if (appearanceBtn) {
        event.preventDefault();
        event.stopPropagation();
        void toggleAppearanceWithTransition(vpNav, event, appearanceBtn, lightTitle, darkTitle);
        return;
      }

      const hamburgerBtn = target.closest<HTMLButtonElement>("button.VPNavBarHamburger");
      if (hamburgerBtn) {
        event.preventDefault();
        event.stopPropagation();
        setScreenOpen(!screenOpen);
        return;
      }

      if (extraButton && target.closest(".VPNavBarExtra > button.button")) {
        event.preventDefault();
        event.stopPropagation();
        const expanded = extraButton.getAttribute("aria-expanded") === "true";
        setExtraOpen(!expanded);
        return;
      }

      if (screenOpen && target.closest("#VPNavScreen a")) {
        setScreenOpen(false);
      }
    };
    vpNav.addEventListener("click", onNavClick);
    cleanups.push(() => vpNav.removeEventListener("click", onNavClick));

    const onPopState = () => syncNavActiveLinks(vpNav, window.location.pathname);
    window.addEventListener("popstate", onPopState);
    cleanups.push(() => window.removeEventListener("popstate", onPopState));

    if (navBar) {
      if (root.querySelector(".VPContent.is-home")) navBar.classList.add("home");
      if (root.querySelector(".VPContent.has-sidebar")) navBar.classList.add("has-sidebar");
      const syncScrollTop = () => {
        navBar.classList.toggle("top", window.scrollY === 0);
      };
      syncScrollTop();
      window.addEventListener("scroll", syncScrollTop, { passive: true });
      cleanups.push(() => window.removeEventListener("scroll", syncScrollTop));
    }

    if (typeof window.matchMedia === "function") {
      const desktopMedia = window.matchMedia(MOBILE_BREAKPOINT_QUERY);
      const onMediaChange = (event: MediaQueryListEvent) => {
        if (event.matches && screenOpen) setScreenOpen(false);
      };
      desktopMedia?.addEventListener?.("change", onMediaChange);
      cleanups.push(() => desktopMedia?.removeEventListener?.("change", onMediaChange));
    }

    const onResize = () => {
      if (window.innerWidth >= 768 && screenOpen) setScreenOpen(false);
    };
    window.addEventListener("resize", onResize, { passive: true });
    cleanups.push(() => window.removeEventListener("resize", onResize));
  }

  const onDocumentClick = (event: MouseEvent) => {
    if (!extraFlyout || !extraButton) return;
    if (extraButton.getAttribute("aria-expanded") === "true" && !extraFlyout.contains(event.target as Node | null)) {
      setExtraOpen(false);
    }
  };
  document.addEventListener("click", onDocumentClick);
  cleanups.push(() => document.removeEventListener("click", onDocumentClick));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      if (screenOpen) {
        event.preventDefault();
        setScreenOpen(false, true);
        return;
      }
      if (extraButton?.getAttribute("aria-expanded") === "true") {
        setExtraOpen(false);
        extraButton.focus();
        return;
      }
    }
    if (event.defaultPrevented) return;
    if (options.isSearchOpen?.() || document.querySelector('[role="dialog"][aria-modal="true"]')) {
      return;
    }
    const hotkey =
      ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") ||
      (event.key === "/" && !isTypingTarget(event.target));
    if (hotkey && options.onOpenSearch) {
      event.preventDefault();
      openSearch();
    }
  };
  document.addEventListener("keydown", onKeyDown);
  cleanups.push(() => document.removeEventListener("keydown", onKeyDown));

  return () => {
    if (screenOpen) setScreenOpen(false);
    for (const cleanup of cleanups) cleanup();
  };
}
