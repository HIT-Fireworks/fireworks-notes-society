import { flushPromises, mount } from "@vue/test-utils";
import { zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import FilePreview from "../../.vitepress/theme/components/FilePreview.vue";
import type { ResourceFile } from "../../.vitepress/theme/resource-tree";
function render(name: string, content: string, size = new TextEncoder().encode(content).length) {
  const fetch = vi.fn(async () => new Response(new TextEncoder().encode(content)));
  vi.stubGlobal("fetch", fetch);
  const file: ResourceFile = { name, size, repoId: "course", treeSha: "b".repeat(40),
    commit: "a".repeat(40), path: `笔记/${name}`, routeKind: "笔记" };
  const controller = new AbortController();
  const preview = mount(FilePreview, { props: { file, startPage: 1, signal: controller.signal } });
  return { preview, fetch };
}

afterEach(() => vi.unstubAllGlobals());

it("Markdown 显示正文，不执行脚本或加载外部图片", async () => {
  const { preview, fetch } = render("笔记.md", "# 示例\n\n**内容**\n\n![外链](https://example.invalid/a.png)\n\n<script>alert(1)</script>");
  try {
    await vi.waitFor(() => expect(preview.find("article strong").text()).toBe("内容"));
    expect(preview.get("article h1").text()).toBe("示例");
    expect(preview.find("img, script, iframe, a").exists()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally { preview.unmount(); }
});

it("文本按原字符展示，超限与不完整文件明确失败", async () => {
  const normal = render("笔记.txt", "<b>公开文本</b>");
  await flushPromises();
  expect(normal.preview.get("pre").text()).toBe("<b>公开文本</b>");
  expect(normal.preview.find("b").exists()).toBe(false);
  normal.preview.unmount();
  const tooLarge = render("大文件.pdf", "", 101 * 1024 * 1024);
  await flushPromises();
  expect(tooLarge.fetch).not.toHaveBeenCalled();
  expect(tooLarge.preview.get('[role="alert"]').text()).toContain("在线预览上限");
  tooLarge.preview.unmount();
  const short = render("未收全.txt", "仅前段", 127);
  await flushPromises();
  expect(short.preview.get('[role="alert"]').text()).toContain("预览失败");
  short.preview.unmount();
});

it("ZIP 仅展示目录与大小，不执行代码并支持筛选", async () => {
  const archive = zipSync({
    "notes/第一讲.md": new TextEncoder().encode("# Hello"),
    "code/demo.py": new TextEncoder().encode("print('safe')"),
  });
  const fetch = vi.fn(async () => new Response(archive));
  vi.stubGlobal("fetch", fetch);
  const file: ResourceFile = {
    name: "课程包.zip", size: archive.byteLength, repoId: "course", treeSha: "b".repeat(40),
    commit: "a".repeat(40), path: "其他/课程包.zip", routeKind: "其他",
  };
  const controller = new AbortController();
  const preview = mount(FilePreview, { props: { file, startPage: 1, signal: controller.signal } });
  try {
    await vi.waitFor(() => expect(preview.text()).toContain("notes/第一讲.md"));
    expect(preview.text()).toContain("code/demo.py");
    expect(preview.text()).toContain("ZIP 压缩包 · 2 个文件");
    expect(preview.text()).toContain("不会在线解压或执行任何代码");
  } finally { preview.unmount(); }
});
