import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, expect, it } from "vitest";
import SiteHeader from "../../.vitepress/theme/components/SiteHeader.vue";

function mountAt(pathname: string) {
  window.history.replaceState(null, "", pathname);
  return mount(SiteHeader);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  document.documentElement.classList.remove("dark");
});

it("保留原版四项主导航与 GitHub 入口，且路径高亮兼容无尾斜杠与子路由", async () => {
  const home = mountAt("/");
  try {
    await nextTick();
    const labels = home.findAll("nav a").map((a) => a.text());
    expect(labels).toEqual(["主页", "课程中心", "全部资料", "友站", "GitHub"]);
    expect(home.find('nav a[href="/"]').attributes("aria-current")).toBe("page");
    expect(home.find('nav a[href="/courses/"]').attributes("aria-current")).toBeUndefined();
  } finally {
    home.unmount();
  }

  const coursesClean = mountAt("/courses");
  try {
    await nextTick();
    expect(coursesClean.find('nav a[href="/courses/"]').attributes("aria-current")).toBe("page");
  } finally {
    coursesClean.unmount();
  }

  const courseDetail = mountAt("/courses/22MA15001");
  try {
    await nextTick();
    expect(courseDetail.find('nav a[href="/courses/"]').attributes("aria-current")).toBe("page");
    expect(courseDetail.find('nav a[href="/"]').attributes("aria-current")).toBeUndefined();
  } finally {
    courseDetail.unmount();
  }

  const friendsClean = mountAt("/friends");
  try {
    await nextTick();
    expect(friendsClean.find('nav a[href="/friends/"]').attributes("aria-current")).toBe("page");
  } finally {
    friendsClean.unmount();
  }

  const nonPrefix = mountAt("/courses-extra");
  try {
    await nextTick();
    expect(nonPrefix.find('nav a[href="/courses/"]').attributes("aria-current")).toBeUndefined();
  } finally {
    nonPrefix.unmount();
  }
});

it("移动端菜单可展开、按 Esc 或点遮罩与链接关闭", async () => {
  const wrapper = mountAt("/");
  try {
    await nextTick();
    const toggle = wrapper.get("button.menu-toggle");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(wrapper.get("nav#site-menu").classes()).toContain("expanded");
    expect(wrapper.find("button.menu-backdrop").exists()).toBe(true);

    await wrapper.get("button.menu-backdrop").trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("false");

    await toggle.trigger("click");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await nextTick();
    expect(toggle.attributes("aria-expanded")).toBe("false");
  } finally {
    wrapper.unmount();
  }
});
