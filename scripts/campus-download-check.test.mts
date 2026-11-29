import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  checkCampusDownload,
  createCampusDownloadChecker as makeChecker,
  observeCampusNetwork,
} from "../.vitepress/theme/campus-download-check.ts";
import type { CampusDownloadProbeConfig } from "../.vitepress/theme/campus-download-probes.ts";

const campusDownloadProbes: CampusDownloadProbeConfig = {
  version: "fixture-v1", requiredSuccesses: 1, imageTimeoutMs: 4_000, totalTimeoutMs: 9_000,
  groups: [{ urls: ["https://one.example/primary.png", "https://one.example/standby.png"] }],
};
const createCampusDownloadChecker = (config = campusDownloadProbes) => makeChecker(config);

const CACHE_KEY = "fireworks:campus-download:success:v1";
const TTL = 300_000;

async function flush() {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
}

class Clock {
  now = 1_800_000_000_000;
  nextId = 0;
  timers = new Map<number, { at: number; run: () => void }>();
  setTimeout = (run: () => void, delay: number) => {
    const id = ++this.nextId;
    this.timers.set(id, { at: this.now + delay, run });
    return id;
  };
  clearTimeout = (id: number) => { this.timers.delete(id); };
  async advance(ms: number) {
    const end = this.now + ms;
    while (true) {
      const next = [...this.timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      this.now = next[1].at;
      this.timers.delete(next[0]);
      next[1].run();
      await flush();
    }
    this.now = end;
    await flush();
  }
}

class MemoryStorage {
  data = new Map<string, string>();
  readDenied = false;
  writeDenied = false;
  removeDenied = false;
  getItem(key: string) {
    if (this.readDenied) throw new Error("read denied");
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.writeDenied) throw new Error("write denied");
    this.data.set(key, value);
  }
  removeItem(key: string) {
    if (this.removeDenied) throw new Error("removal denied");
    this.data.delete(key);
  }
}

class Events extends EventTarget {
  listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  override addEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    if (callback) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(callback);
    }
    super.addEventListener(type, callback, options);
  }
  override removeEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) {
    if (callback) this.listeners.get(type)?.delete(callback);
    super.removeEventListener(type, callback, options);
  }
  get listenerCount() {
    return [...this.listeners.values()].reduce((count, set) => count + set.size, 0);
  }
}

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  referrerPolicy = "";
  crossOrigin = null;
  requestedSrc = "";
  policyAtRequest = "";
  stopped = false;
  decodeCalls = 0;
  decodeThrows = false;
  decoded = Promise.withResolvers<void>();
  set src(value: string) {
    this.requestedSrc = value;
    this.policyAtRequest = this.referrerPolicy;
  }
  removeAttribute(name: string) {
    assert.equal(name, "src");
    this.stopped = true;
  }
  decode() {
    this.decodeCalls += 1;
    if (this.decodeThrows) throw new Error("decode threw");
    return this.decoded.promise;
  }
  load(width = 2, height = 3) {
    this.naturalWidth = width;
    this.naturalHeight = height;
    this.onload?.();
  }
  succeed(width = 2, height = 3) {
    this.load(width, height);
    this.decoded.resolve();
  }
  fail() { this.onerror?.(); }
}

function replace(t: TestContext, target: object, key: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(target, key, original);
    else Reflect.deleteProperty(target, key);
  });
}

function fixture(t: TestContext, hasConnection = true) {
  const clock = new Clock();
  const storage = new MemoryStorage();
  const connection = new Events();
  const browser = Object.assign(new Events(), {
    navigator: { onLine: true, connection: hasConnection ? connection : undefined },
    storageDenied: false,
    storageMissing: false,
  });
  Object.defineProperty(browser, "sessionStorage", {
    get() {
      if (browser.storageDenied) throw new Error("storage denied");
      return browser.storageMissing ? undefined : storage;
    },
  });
  const images: FakeImage[] = [];
  replace(t, globalThis, "window", browser);
  replace(t, globalThis, "Image", class extends FakeImage {
    constructor() { super(); images.push(this); }
  });
  replace(t, Date, "now", () => clock.now);
  replace(t, globalThis, "setTimeout", clock.setTimeout);
  replace(t, globalThis, "clearTimeout", clock.clearTimeout);
  return { clock, storage, connection, browser, images };
}

type Checker = ReturnType<typeof createCampusDownloadChecker>;
function begin(checker: Checker) {
  const controller = new AbortController();
  return { controller, result: checker.checkCampusDownload(controller.signal) };
}
function cached(now: number, version = campusDownloadProbes.version) {
  return { version, verifiedAt: now, validUntil: now + TTL };
}
function assertStopped(image: FakeImage) {
  assert.equal(image.stopped, true);
  assert.equal(image.onload, null);
  assert.equal(image.onerror, null);
}

const independentGroups: CampusDownloadProbeConfig = {
  ...campusDownloadProbes,
  version: "independent-test-v1",
  requiredSuccesses: 2,
  groups: [
    { urls: ["https://one.example/primary.png", "https://one.example/standby.png"] },
    { urls: ["https://two.example/primary.png", "https://two.example/standby.png"] },
  ],
};

test("SSR import and invocation do not need browser APIs", async () => {
  assert.equal(typeof window, "undefined");
  assert.equal(await checkCampusDownload(new AbortController().signal), 0);
  let invalidated = false;
  observeCampusNetwork(() => { invalidated = true; })();
  assert.equal(invalidated, false);
});

test("primary success requires decoding and returns a non-sliding five-minute session deadline", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  const attempt = begin(checker);
  const image = f.images[0];
  assert.equal(image.policyAtRequest, "no-referrer");
  assert.equal(image.crossOrigin, null);
  const url = new URL(image.requestedSrc);
  assert.ok(url.searchParams.get("_cb"));
  url.search = "";
  assert.equal(url.href, campusDownloadProbes.groups[0].urls[0]);
  image.load();
  await flush();
  assert.equal(image.decodeCalls, 1);
  assert.equal(f.storage.data.size, 0);
  await f.clock.advance(20);
  image.decoded.resolve();
  const validUntil = await attempt.result;
  assert.equal(validUntil, f.clock.now + TTL);
  assert.equal(f.images.length, 1);
  assertStopped(image);
  assert.equal(f.clock.timers.size, 0);
  assert.deepEqual(JSON.parse(f.storage.getItem(CACHE_KEY)!), cached(f.clock.now));
  await f.clock.advance(60_000);
  assert.equal(await begin(checker).result, validUntil);
  assert.equal(f.images.length, 1);
  assert.equal(await begin(createCampusDownloadChecker()).result, validUntil);
});

test("network failure tries the standby with a distinct fresh query", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker());
  f.images[0].fail();
  await flush();
  assertStopped(f.images[0]);
  assert.equal(f.images.length, 2);
  const standby = new URL(f.images[1].requestedSrc);
  assert.notEqual(standby.searchParams.get("_cb"), new URL(f.images[0].requestedSrc).searchParams.get("_cb"));
  standby.search = "";
  assert.equal(standby.href, campusDownloadProbes.groups[0].urls[1]);
  assert.equal(f.images[1].policyAtRequest, "no-referrer");
  assert.equal(f.images[1].crossOrigin, null);
  f.images[1].succeed();
  assert.equal(await attempt.result, f.clock.now + TTL);
  assert.equal(f.clock.timers.size, 0);
});

for (const failure of ["decode rejection", "decode throw", "zero width", "zero height"] as const) {
  test(`${failure} fails closed and permits immediate retry`, async (t) => {
    const f = fixture(t);
    const checker = createCampusDownloadChecker();
    const attempt = begin(checker);
    const image = f.images[0];
    if (failure === "decode rejection") {
      image.load();
      image.decoded.reject(new Error("invalid image"));
    } else if (failure === "decode throw") {
      image.decodeThrows = true;
      image.load();
    } else {
      image.succeed(failure === "zero width" ? 0 : 1, failure === "zero height" ? 0 : 1);
    }
    await flush();
    assert.equal(f.images.length, 2);
    f.images[1].fail();
    assert.equal(await attempt.result, 0);
    assert.equal(f.storage.data.size, 0);
    assert.equal(f.clock.timers.size, 0);
    assertStopped(image);
    const retry = begin(checker);
    assert.equal(f.images.length, 3);
    assert.notEqual(f.images[0].requestedSrc, f.images[2].requestedSrc);
    f.images[2].succeed();
    assert.equal(await retry.result, f.clock.now + TTL);
  });
}

test("per-image timeout leaves time for the standby and ignores the old load callback", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker());
  const lateLoad = f.images[0].onload!;
  await f.clock.advance(campusDownloadProbes.imageTimeoutMs);
  assertStopped(f.images[0]);
  assert.equal(f.images.length, 2);
  lateLoad();
  f.images[0].decoded.resolve();
  await flush();
  assert.equal(f.images[0].decodeCalls, 0);
  assert.equal(f.storage.data.size, 0);
  f.images[1].succeed();
  assert.equal(await attempt.result, f.clock.now + TTL);
});

test("two per-image deadlines fail without a negative cache", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  const attempt = begin(checker);
  await f.clock.advance(campusDownloadProbes.imageTimeoutMs * 2);
  assert.equal(await attempt.result, 0);
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.clock.timers.size, 0);
  f.images.forEach(assertStopped);
  const retry = begin(checker);
  assert.equal(f.images.length, 3);
  retry.controller.abort();
  assert.equal(await retry.result, 0);
});

test("total deadline cancels a pending standby decode and rejects its late success", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker({ ...campusDownloadProbes, totalTimeoutMs: 6_000 });
  const attempt = begin(checker);
  await f.clock.advance(4_000);
  f.images[1].load();
  await f.clock.advance(2_000);
  assert.equal(await attempt.result, 0);
  f.images[1].decoded.resolve();
  await flush();
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.clock.timers.size, 0);
  f.images.forEach(assertStopped);
});

test("wall-clock deadlines reject late callbacks even before delayed timers run", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  const attempt = begin(checker);
  f.clock.now += campusDownloadProbes.imageTimeoutMs;
  f.images[0].succeed();
  await flush();
  assert.equal(f.images.length, 2);
  assert.equal(f.storage.data.size, 0);
  f.clock.now += campusDownloadProbes.totalTimeoutMs;
  f.images[1].succeed();
  assert.equal(await attempt.result, 0);
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.clock.timers.size, 0);
});

for (const duringDecode of [false, true]) {
  test(`caller cancellation during ${duringDecode ? "decoding" : "loading"} cannot later authorize`, async (t) => {
    const f = fixture(t);
    const attempt = begin(createCampusDownloadChecker());
    const image = f.images[0];
    const lateLoad = image.onload!;
    const lateError = image.onerror!;
    if (duringDecode) image.load();
    attempt.controller.abort();
    assert.equal(await attempt.result, 0);
    lateLoad();
    lateError();
    image.decoded.resolve();
    await flush();
    assert.equal(f.images.length, 1);
    assert.equal(f.storage.data.size, 0);
    assert.equal(f.clock.timers.size, 0);
    assertStopped(image);
  });
}

test("abort after decode resolution but before completion cannot write success", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker());
  f.images[0].succeed();
  attempt.controller.abort();
  assert.equal(await attempt.result, 0);
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.clock.timers.size, 0);
});

test("an already-aborted caller cannot consume a valid session cache", async (t) => {
  const f = fixture(t);
  f.storage.setItem(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
  const controller = new AbortController();
  controller.abort();
  assert.equal(await createCampusDownloadChecker().checkCampusDownload(controller.signal), 0);
  assert.equal(f.images.length, 0);
});

test("one caller's cancellation does not cancel another caller's fresh check", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  const first = begin(checker);
  const second = begin(checker);
  first.controller.abort();
  assert.equal(await first.result, 0);
  assert.equal(f.images[1].stopped, false);
  f.images[1].succeed();
  assert.equal(await second.result, f.clock.now + TTL);
  assert.equal(f.clock.timers.size, 0);
});

test("cache expiry at the exact deadline starts a fresh check", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  f.storage.setItem(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
  await f.clock.advance(TTL);
  const attempt = begin(checker);
  assert.equal(f.images.length, 1);
  assert.equal(f.storage.data.size, 0);
  f.images[0].succeed();
  assert.equal(await attempt.result, f.clock.now + TTL);
});

test("configuration version changes invalidate a prior success", async (t) => {
  const f = fixture(t);
  f.storage.setItem(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
  const checker = createCampusDownloadChecker({ ...campusDownloadProbes, version: "next-config" });
  const attempt = begin(checker);
  assert.equal(f.images.length, 1);
  f.images[0].succeed();
  assert.equal(await attempt.result, f.clock.now + TTL);
  assert.equal(JSON.parse(f.storage.getItem(CACHE_KEY)!).version, "next-config");
});

test("malformed, expired, future, and non-five-minute cache entries never grant access", async (t) => {
  const f = fixture(t);
  const now = f.clock.now;
  const good = cached(now);
  const invalid = [
    "{", "null", "[]", "true", '"success"', "{}",
    JSON.stringify({ ...good, version: "old" }),
    JSON.stringify(cached(now - TTL)),
    JSON.stringify(cached(now + 1)),
    JSON.stringify({ ...good, verifiedAt: 0 }),
    JSON.stringify({ ...good, verifiedAt: String(now) }),
    JSON.stringify({ ...good, validUntil: String(now + TTL) }),
    JSON.stringify({ ...good, verifiedAt: now + 0.5, validUntil: now + TTL + 0.5 }),
    JSON.stringify({ ...good, validUntil: now + TTL * 100 }),
    JSON.stringify({ ...good, validUntil: now + TTL - 1 }),
    JSON.stringify({ ...good, validUntil: null }),
    `{"version":"${good.version}","verifiedAt":${now},"validUntil":1e999}`,
  ];
  for (const entry of invalid) {
    f.storage.data.set(CACHE_KEY, entry);
    const count = f.images.length;
    const attempt = begin(createCampusDownloadChecker());
    assert.equal(f.images.length, count + 1, entry);
    assert.equal(f.storage.data.size, 0, entry);
    attempt.controller.abort();
    assert.equal(await attempt.result, 0);
  }
});

test("external session cache removal is respected on the next invocation", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  const first = begin(checker);
  f.images[0].succeed();
  await first.result;
  f.storage.removeItem(CACHE_KEY);
  const next = begin(checker);
  assert.equal(f.images.length, 2);
  next.controller.abort();
  assert.equal(await next.result, 0);
});

for (const mode of ["access", "read", "write", "missing"] as const) {
  test(`unavailable session storage (${mode}) still permits a fresh success but never a cached pass`, async (t) => {
    const f = fixture(t);
    const checker = createCampusDownloadChecker();
    if (mode !== "write") f.storage.data.set(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
    f.browser.storageDenied = mode === "access";
    f.browser.storageMissing = mode === "missing";
    f.storage.readDenied = mode === "read";
    f.storage.writeDenied = mode === "write";
    const first = begin(checker);
    assert.equal(f.images.length, 1);
    f.images[0].succeed();
    assert.equal(await first.result, f.clock.now + TTL);
    const next = begin(checker);
    assert.equal(f.images.length, 2);
    next.controller.abort();
    assert.equal(await next.result, 0);
  });
}

for (const event of ["online", "offline", "change"] as const) {
  test(`${event} invalidates cached and pending success, and cleanup removes listeners`, async (t) => {
    const f = fixture(t);
    const checker = createCampusDownloadChecker();
    let invalidations = 0;
    const cleanup = checker.observeCampusNetwork(() => {
      assert.equal(f.storage.data.size, 0);
      invalidations += 1;
    });
    assert.equal(f.browser.listenerCount, 2);
    assert.equal(f.connection.listenerCount, 1);
    const target = event === "change" ? f.connection : f.browser;
    const first = begin(checker);
    f.images[0].succeed();
    await first.result;
    target.dispatchEvent(new Event(event));
    assert.equal(invalidations, 1);
    const second = begin(checker);
    const third = begin(checker);
    f.images[1].load();
    target.dispatchEvent(new Event(event));
    assert.equal(await second.result, 0);
    assert.equal(await third.result, 0);
    f.images[1].decoded.resolve();
    f.images[2].succeed();
    await flush();
    assert.equal(invalidations, 2);
    assert.equal(f.storage.data.size, 0);
    assert.equal(f.clock.timers.size, 0);
    f.images.forEach(assertStopped);
    cleanup();
    cleanup();
    assert.equal(f.browser.listenerCount, 0);
    assert.equal(f.connection.listenerCount, 0);
    f.storage.setItem(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
    target.dispatchEvent(new Event(event));
    assert.equal(invalidations, 2);
    assert.equal(f.storage.data.size, 1);
  });
}

test("online/offline observation works without Network Information support", (t) => {
  const f = fixture(t, false);
  let invalidations = 0;
  const cleanup = createCampusDownloadChecker().observeCampusNetwork(() => { invalidations += 1; });
  f.browser.dispatchEvent(new Event("offline"));
  assert.equal(invalidations, 1);
  assert.equal(f.connection.listenerCount, 0);
  cleanup();
  assert.equal(f.browser.listenerCount, 0);
});

test("network invalidation cannot resurrect a cache when storage removal was denied", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  const original = JSON.stringify(cached(f.clock.now));
  f.storage.data.set(CACHE_KEY, original);
  const cleanup = checker.observeCampusNetwork(() => {});
  f.storage.removeDenied = true;
  f.connection.dispatchEvent(new Event("change"));
  assert.equal(f.storage.data.get(CACHE_KEY), original);
  const first = begin(checker);
  assert.equal(f.images.length, 1);
  first.controller.abort();
  assert.equal(await first.result, 0);
  f.storage.removeDenied = false;
  const retry = begin(checker);
  assert.equal(f.images.length, 2);
  assert.equal(f.storage.data.size, 0);
  f.images[1].fail();
  await flush();
  f.images[2].fail();
  assert.equal(await retry.result, 0);
  assert.equal(f.storage.data.size, 0);
  const afterReload = begin(createCampusDownloadChecker());
  assert.equal(f.images.length, 4);
  f.images[3].succeed();
  assert.equal(await afterReload.result, f.clock.now + TTL);
  cleanup();
});

test("already-offline navigation rejects and invalidates a previously valid session cache", async (t) => {
  const f = fixture(t);
  const checker = createCampusDownloadChecker();
  f.storage.setItem(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
  f.browser.navigator.onLine = false;
  assert.equal(await begin(checker).result, 0);
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.images.length, 0);
  f.browser.navigator.onLine = true;
  const next = begin(checker);
  assert.equal(f.images.length, 1);
  f.images[0].succeed();
  assert.equal(await next.result, f.clock.now + TTL);
});

test("an offline transition without an event still rejects a pending success", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker());
  f.images[0].load();
  f.browser.navigator.onLine = false;
  f.images[0].decoded.resolve();
  assert.equal(await attempt.result, 0);
  assert.equal(f.storage.data.size, 0);
});

test("independent groups each contribute one vote and may use their own standby", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker(independentGroups));
  assert.equal(f.images.length, 2);
  f.images[0].succeed();
  f.images[1].fail();
  await flush();
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.images.length, 3);
  assert.equal(new URL(f.images[2].requestedSrc).hostname, "two.example");
  f.images[2].succeed();
  assert.equal(await attempt.result, f.clock.now + TTL);
});

test("two URLs in one successful group cannot substitute for a second group vote", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker(independentGroups));
  f.images[0].succeed();
  f.images[1].fail();
  await flush();
  f.images[2].fail();
  assert.equal(await attempt.result, 0);
  assert.equal(f.images.length, 3);
  assert.equal(f.storage.data.size, 0);
  assert.equal(f.clock.timers.size, 0);
});

test("reaching the configured quorum stops the other groups immediately", async (t) => {
  const f = fixture(t);
  const attempt = begin(createCampusDownloadChecker({ ...independentGroups, requiredSuccesses: 1 }));
  const lateLoad = f.images[1].onload!;
  f.images[0].succeed();
  assert.equal(await attempt.result, f.clock.now + TTL);
  assertStopped(f.images[1]);
  lateLoad();
  f.images[1].decoded.resolve();
  await flush();
  assert.equal(f.images.length, 2);
  assert.equal(f.images[1].decodeCalls, 0);
  assert.equal(f.clock.timers.size, 0);
});

test("invalid vote counts cannot authorize from an empty quorum or a session cache", async (t) => {
  const f = fixture(t);
  f.storage.setItem(CACHE_KEY, JSON.stringify(cached(f.clock.now)));
  for (const requiredSuccesses of [0, -1, 0.5, 2, Number.NaN]) {
    const checker = createCampusDownloadChecker({ ...campusDownloadProbes, requiredSuccesses });
    assert.equal(await begin(checker).result, 0);
  }
  assert.equal(f.images.length, 0);
});
