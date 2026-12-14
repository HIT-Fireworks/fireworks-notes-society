import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, nextTick, type PropType, type VNode } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseDetailFile } from "../../.vitepress/theme/course-catalog";
import RepositoryResources from "../../.vitepress/theme/components/RepositoryResources.vue";

const boundaries = vi.hoisted(() => ({
  check: vi.fn<(signal: AbortSignal) => Promise<number>>(),
  observe: vi.fn<(invalidate: () => void) => () => void>(),
  refresh: vi.fn(),
}));

vi.mock("../../.vitepress/theme/campus-download-check", () => ({
  checkCampusDownload: boundaries.check,
  observeCampusNetwork: boundaries.observe,
}));
vi.mock("../../.vitepress/theme/resource-tree-refresh", () => ({
  refreshResourceRepository: boundaries.refresh,
}));
vi.mock("primevue/usetoast", () => ({
  useToast: () => ({ add: vi.fn() }),
}));

// These stubs replace PrimeVue plumbing, not the component's scoped slots,
// download anchors, click handlers, search filtering, or gate state machine.
interface TreeNode {
  key: string;
  children?: TreeNode[];
}
const TreeTableStub = defineComponent({
  inheritAttrs: false,
  props: {
    value: { type: Array as PropType<TreeNode[]>, required: true },
    expandedKeys: { type: Object as PropType<Record<string, boolean>>, default: () => ({}) },
  },
  setup(props, { attrs, slots }) {
    return () => {
      const columns = slots.default?.() ?? [];
      const rows = (nodes: TreeNode[]): VNode[] => nodes.flatMap((node) => [
        h("tr", { key: node.key }, columns.map((column, index) => {
          const body = column.children && !Array.isArray(column.children)
            && typeof column.children === "object" ? column.children.body : undefined;
          return h("td", { key: index }, typeof body === "function" ? body({ node }) : []);
        })),
        ...(node.children && props.expandedKeys[node.key] ? rows(node.children) : []),
      ]);
      return h("table", attrs, [h("tbody", rows(props.value))]);
    };
  },
});
const DialogStub = defineComponent({
  inheritAttrs: false,
  props: { visible: Boolean, header: String },
  emits: ["update:visible", "hide"],
  setup(props, { emit, slots }) {
    return () => props.visible ? h("section", { role: "dialog", "aria-label": props.header }, [
      h("button", {
        type: "button",
        "aria-label": "关闭",
        onClick: () => { emit("update:visible", false); emit("hide"); },
      }, "关闭"),
      slots.default?.(),
    ]) : null;
  },
});
const ButtonStub = defineComponent({
  inheritAttrs: false,
  props: { label: String, icon: String, disabled: Boolean, loading: Boolean },
  setup(props, { attrs, slots }) {
    return () => h("button", {
      ...attrs,
      type: "button",
      disabled: props.disabled || props.loading,
    }, slots.default?.() ?? props.label);
  },
});
const InputTextStub = defineComponent({
  inheritAttrs: false,
  props: { modelValue: String },
  emits: ["update:modelValue"],
  setup(props, { attrs, emit }) {
    return () => h("input", {
      ...attrs,
      value: props.modelValue,
      onInput: (event: Event) => emit("update:modelValue", (event.target as HTMLInputElement).value),
    });
  },
});
const ContainerStub = defineComponent({
  setup(_, { slots }) { return () => h("span", slots.default?.()); },
});
const TagStub = defineComponent({
  props: { value: String },
  setup(props) { return () => h("span", props.value); },
});

const files: CourseDetailFile[] = [
  {
    repoId: "test-course",
    commit: "0123456789abcdef0123456789abcdef01234567",
    treeSha: "abcdef0123456789abcdef0123456789abcdef01",
    path: "课件/第 1 讲.pdf",
    name: "第 1 讲.pdf",
    routeKind: "course",
    size: 2048,
  },
  {
    repoId: "test-course",
    commit: "0123456789abcdef0123456789abcdef01234567",
    treeSha: "abcdef0123456789abcdef0123456789abcdef01",
    path: "作业/习题 #2.pdf",
    name: "习题 #2.pdf",
    routeKind: "course",
    size: 4096,
  },
];
const cdnOrigins = ["https://fireworks-eo.jwyihao.top", "https://fireworks-esa.jwyihao.top"];
const fetchMock = vi.fn<typeof fetch>();

interface PendingCheck {
  promise: Promise<number>;
  resolve(value: number): void;
  reject(reason?: unknown): void;
  signal: AbortSignal;
}
function headResponse() {
  return new Response(null, { status: 200, headers: { "EO-Cache-Status": "HIT", "X-Site-Cache-Status": "HIT" } });
}
async function settle() {
  await flushPromises();
  await nextTick();
}

let wrapper: VueWrapper;
let checks: PendingCheck[];
let networkListeners: Set<() => void>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
  checks = [];
  networkListeners = new Set();
  boundaries.check.mockReset().mockImplementation((signal) => {
    // Deliberately ignore abort: late results must be rejected by the UI too.
    const request = { ...Promise.withResolvers<number>(), signal };
    checks.push(request);
    return request.promise;
  });
  boundaries.observe.mockReset().mockImplementation((invalidate) => {
    networkListeners.add(invalidate);
    return () => { networkListeners.delete(invalidate); };
  });
  boundaries.refresh.mockReset().mockResolvedValue({ changed: false, files: [] });
  fetchMock.mockReset().mockImplementation(async () => headResponse());
  vi.stubGlobal("fetch", fetchMock);
  wrapper = mount(RepositoryResources, {
    attachTo: document.body,
    props: { files },
    global: {
      stubs: {
        TreeTable: TreeTableStub,
        Column: true,
        Dialog: DialogStub,
        Button: ButtonStub,
        InputText: InputTextStub,
        IconField: ContainerStub,
        InputIcon: ContainerStub,
        Tag: TagStub,
        Toast: true,
      },
    },
  });
  await settle();
});

afterEach(() => {
  wrapper.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openFile(file: CourseDetailFile, source: "filename" | "download icon" = "filename") {
  const row = wrapper.findAll("tr").find((candidate) => candidate.text().includes(file.name));
  expect(row, `rendered row for ${file.path}`).toBeDefined();
  const selector = source === "filename" ? `button[title="${file.path}"]` : 'button[aria-label="下载资料"]';
  await row!.get(selector).trigger("click");
}
function retryButton() {
  const button = wrapper.findAll("button").find((candidate) => candidate.text().includes("重试"));
  expect(button, "retry action").toBeDefined();
  return button!;
}
function expectNoDownloadHrefs() {
  expect(wrapper.findAll("[href]")).toHaveLength(0);
}
function expectNoUsableDownloads() {
  expect(wrapper.findAll("a[href]").filter((link) => link.isVisible())).toHaveLength(0);
}
function expectCurrentLinks(file: CourseDetailFile) {
  const links = wrapper.findAll("a[href]");
  expect(links).toHaveLength(2);
  expect(links.every((link) => link.isVisible())).toBe(true);
  const urls = links.map((link) => new URL(link.attributes("href")!));
  expect(urls.map((url) => url.origin).sort()).toEqual([...cdnOrigins].sort());
  for (const url of urls) {
    expect(decodeURIComponent(url.pathname)).toBe(`/gh/${file.repoId}/${file.path}`);
    expect(url.searchParams.get("ref")).toBe(file.commit);
  }
  return urls.map((url) => url.href).sort();
}
function expectApprovedProbes(file: CourseDetailFile) {
  const links = expectCurrentLinks(file);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const probeUrls = fetchMock.mock.calls.map(([input, options]) => {
    expect(options?.method).toBe("HEAD");
    return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url).href;
  });
  expect(probeUrls.sort()).toEqual(links);
}
async function invalidateNetwork() {
  expect(networkListeners.size).toBeGreaterThan(0);
  for (const invalidate of [...networkListeners]) invalidate();
  await settle();
}

describe("campus download gate in RepositoryResources", () => {
  it("keeps the public tree searchable without checking the campus or contacting a CDN", async () => {
    expect(wrapper.text()).toContain(files[0].name);
    expect(wrapper.text()).toContain(files[1].name);
    expectNoDownloadHrefs();

    const search = wrapper.get('input[aria-label="搜索资料"]');
    await search.setValue("课件");
    expect(wrapper.text()).toContain(files[0].name);
    expect(wrapper.text()).not.toContain(files[1].name);
    await search.setValue("no-matching-file");
    expect(wrapper.text()).not.toContain(files[0].name);
    expect(wrapper.text()).not.toContain(files[1].name);
    await search.setValue("");
    for (const folder of wrapper.findAll('button[aria-expanded="false"]')) {
      await folder.trigger("click");
    }
    expect(wrapper.text()).toContain(files[0].name);
    expect(wrapper.text()).toContain(files[1].name);
    expectNoDownloadHrefs();
    expect(boundaries.check).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["filename", "download icon"] as const)("gates the %s entry through pending, failure and retry before exposing only EO/ESA", async (source) => {
    await openFile(files[0], source);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    expect(boundaries.check).toHaveBeenCalledTimes(1);
    expect(checks[0].signal).toBeInstanceOf(AbortSignal);
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();

    checks[0].resolve(0);
    await settle();
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();

    await retryButton().trigger("click");
    expect(boundaries.check).toHaveBeenCalledTimes(2);
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();

    checks[1].resolve(Date.now() + 60_000);
    await settle();
    expectApprovedProbes(files[0]);
  });

  it("fails closed when the campus check rejects, with an explicit retry", async () => {
    await openFile(files[0]);
    checks[0].reject(new Error("campus check failed"));
    await settle();
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();
    await retryButton().trigger("click");
    expect(boundaries.check).toHaveBeenCalledTimes(2);
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not expose links or probe for a grant that has already expired", async () => {
    await openFile(files[0]);
    checks[0].resolve(Date.now() - 1);
    await settle();
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();
    retryButton();
  });

  it("ignores an old successful check after the dialog is closed", async () => {
    await openFile(files[0]);
    await wrapper.get('[role="dialog"] button[aria-label="关闭"]').trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    checks[0].resolve(Date.now() + 60_000);
    await settle();
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["before", "after"] as const)("ignores the old file's approval resolving %s the current file's approval", async (order) => {
    await openFile(files[0]);
    await openFile(files[1], "download icon");
    expect(boundaries.check).toHaveBeenCalledTimes(2);
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();

    if (order === "before") {
      checks[0].resolve(Date.now() + 60_000);
      await settle();
      expectNoDownloadHrefs();
      expect(fetchMock).not.toHaveBeenCalled();
    }
    checks[1].resolve(Date.now() + 60_000);
    await settle();
    expectApprovedProbes(files[1]);

    if (order === "after") {
      checks[0].resolve(Date.now() + 60_000);
      await settle();
      expectApprovedProbes(files[1]);
    }
  });

  it("removes the previous file's approved links while a new file is pending or blocked", async () => {
    await openFile(files[0]);
    checks[0].resolve(Date.now() + 60_000);
    await settle();
    expectApprovedProbes(files[0]);

    await openFile(files[1]);
    expect(boundaries.check).toHaveBeenCalledTimes(2);
    expectNoDownloadHrefs();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    checks[1].resolve(0);
    await settle();
    expectNoDownloadHrefs();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    retryButton();
  });

  it("invalidates approved links on a network change even when old HEAD requests finish later", async () => {
    const heads = [Promise.withResolvers<Response>(), Promise.withResolvers<Response>()];
    fetchMock.mockImplementationOnce(() => heads[0].promise).mockImplementationOnce(() => heads[1].promise);
    await openFile(files[0]);
    checks[0].resolve(Date.now() + 60_000);
    await settle();
    expectApprovedProbes(files[0]);

    await invalidateNetwork();
    expectNoUsableDownloads();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const head of heads) head.resolve(headResponse());
    await settle();
    expectNoUsableDownloads();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not accept an in-flight approval from before a network change", async () => {
    await openFile(files[0]);
    await invalidateNetwork();
    checks[0].resolve(Date.now() + 60_000);
    await settle();
    expectNoDownloadHrefs();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("removes usable links when the absolute approval expiry passes without making new CDN requests", async () => {
    await openFile(files[0]);
    const expiresAt = Date.now() + 5_000;
    checks[0].resolve(expiresAt);
    await settle();
    expectApprovedProbes(files[0]);

    await vi.advanceTimersByTimeAsync(expiresAt - Date.now() + 1);
    await settle();
    expectNoUsableDownloads();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("cancels an expired link click even before a suspended tab runs its timers", async () => {
    await openFile(files[0]);
    const expiresAt = Date.now() + 5_000;
    checks[0].resolve(expiresAt);
    await settle();
    const link = wrapper.get("a[href]").element;

    vi.setSystemTime(expiresAt + 1);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    expect(link.dispatchEvent(click)).toBe(false);
    await nextTick();
    expectNoDownloadHrefs();
    expect(checks).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("勾目录再选文件不重复；检索后仅选当前结果且 ZIP 受校园网限制", async () => {
    const folder = wrapper.get('input[aria-label="选择目录：课件"]');
    await folder.setValue(true);
    expect(wrapper.get('.batch').text()).toContain('已选 1 件');
    expect((wrapper.get('input[aria-label^="选择文件：课件"]').element as HTMLInputElement).checked).toBe(true);
    await wrapper.get('input[aria-label="搜索资料"]').setValue("作业");
    await wrapper.get('.select-visible input').setValue(true);
    expect(wrapper.get('.batch').text()).toContain('已选 2 件');
    await wrapper.get('.select-visible input').setValue(false);
    expect(wrapper.get('.batch').text()).toContain('已选 1 件');
    await wrapper.get('.archive-download').trigger('click');
    checks[0].resolve(0);
    await settle();
    expect(wrapper.get('.batch').text()).toContain('校园 VPN');
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoDownloadHrefs();
  });

  it("预览在授权前不请求正文；切换网络时取消，保留搜索词", async () => {
    const search = wrapper.get('input[aria-label="搜索资料"]');
    await search.setValue('课件');
    await wrapper.get('button[aria-label="预览资料"]').trigger('click');
    expect(wrapper.get('[role=dialog]').attributes('aria-label')).toBe('预览资料');
    expect(fetchMock).not.toHaveBeenCalled();
    await invalidateNetwork();
    checks[0].resolve(Date.now() + 30000);
    await settle();
    expect((search.element as HTMLInputElement).value).toBe('课件');
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoDownloadHrefs();
  });
});
