import {
  campusDownloadProbes,
  type CampusDownloadProbeConfig,
} from "./campus-download-probes";

const CACHE_KEY = "fireworks:campus-download:success:v1";
const SUCCESS_TTL_MS = 5 * 60 * 1_000;
let probeSequence = 0;
const isOffline = () => window.navigator.onLine === false;

function probeImage(
  url: string,
  signal: AbortSignal,
  totalDeadline: number,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Math.min(totalDeadline, Date.now() + timeoutMs);
  if (signal.aborted || Date.now() >= deadline) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
      resolve(success && !signal.aborted && Date.now() < deadline);
    };
    const onAbort = () => finish(false);
    const timer = setTimeout(onAbort, Math.max(0, deadline - Date.now()));
    signal.addEventListener("abort", onAbort, { once: true });
    image.onerror = () => finish(false);
    image.onload = async () => {
      if (settled) return;
      image.onload = null;
      try {
        await image.decode();
        finish(image.naturalWidth > 0 && image.naturalHeight > 0);
      } catch {
        finish(false);
      }
    };
    try {
      const source = new URL(url);
      source.searchParams.set("_cb", `${Date.now().toString(36)}-${++probeSequence}`);
      image.referrerPolicy = "no-referrer";
      image.src = source.href;
    } catch {
      finish(false);
    }
  });
}

async function probeGroup(
  urls: readonly string[],
  signal: AbortSignal,
  deadline: number,
  imageTimeoutMs: number,
): Promise<boolean> {
  for (const url of urls) {
    if (signal.aborted || Date.now() >= deadline) return false;
    if (await probeImage(url, signal, deadline, imageTimeoutMs)) return true;
  }
  return false;
}

// The factory isolates state for deterministic tests; construction touches no browser APIs.
export function createCampusDownloadChecker(
  config: CampusDownloadProbeConfig = campusDownloadProbes,
) {
  const pending = new Set<AbortController>();
  let ignoreStoredSuccess = false;

  function discardStoredSuccess() {
    // A denied removal must not resurrect the old success if storage returns later.
    ignoreStoredSuccess = true;
    try {
      window.sessionStorage.removeItem(CACHE_KEY);
    } catch {
      // Storage is optional; only a fresh successful probe can grant access now.
    }
  }

  function invalidate() {
    discardStoredSuccess();
    for (const controller of pending) controller.abort();
  }

  function readSuccess(): number {
    if (ignoreStoredSuccess) {
      discardStoredSuccess();
      return 0;
    }
    try {
      const raw = window.sessionStorage.getItem(CACHE_KEY);
      if (raw === null) return 0;
      const cached = JSON.parse(raw);
      const now = Date.now();
      if (
        cached &&
        cached.version === config.version &&
        typeof cached.verifiedAt === "number" &&
        Number.isSafeInteger(cached.verifiedAt) &&
        cached.verifiedAt > 0 &&
        cached.verifiedAt <= now &&
        typeof cached.validUntil === "number" &&
        Number.isSafeInteger(cached.validUntil) &&
        cached.validUntil === cached.verifiedAt + SUCCESS_TTL_MS &&
        cached.validUntil > now
      ) {
        return cached.validUntil;
      }
    } catch {
      // Corrupt or inaccessible cache entries never count as a successful check.
    }
    discardStoredSuccess();
    return 0;
  }

  async function checkCampusDownload(signal: AbortSignal): Promise<number> {
    if (
      signal.aborted ||
      typeof window === "undefined" ||
      typeof Image === "undefined" ||
      !Number.isInteger(config.requiredSuccesses) ||
      config.requiredSuccesses < 1 ||
      config.requiredSuccesses > config.groups.length
    ) {
      return 0;
    }
    if (isOffline()) {
      invalidate();
      return 0;
    }
    const cached = readSuccess();
    if (signal.aborted) return 0;
    if (cached) return cached;

    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    pending.add(controller);
    const deadline = Date.now() + config.totalTimeoutMs;
    const timer = setTimeout(cancel, config.totalTimeoutMs);
    try {
      const success = await new Promise<boolean>((resolve) => {
        let needed = config.requiredSuccesses;
        let remaining = config.groups.length;
        const recordVote = (passed: boolean) => {
          remaining--;
          if (passed) needed--;
          if (needed === 0) resolve(true);
          else if (needed > remaining) resolve(false);
        };
        for (const group of config.groups) {
          void probeGroup(group.urls, controller.signal, deadline, config.imageTimeoutMs)
            .then(recordVote, () => recordVote(false));
        }
      });
      const verifiedAt = Date.now();
      if (
        !success ||
        signal.aborted ||
        controller.signal.aborted ||
        verifiedAt >= deadline
      ) {
        return 0;
      }
      if (isOffline()) {
        invalidate();
        return 0;
      }
      const validUntil = verifiedAt + SUCCESS_TTL_MS;
      try {
        window.sessionStorage.setItem(
          CACHE_KEY,
          JSON.stringify({ version: config.version, verifiedAt, validUntil }),
        );
        ignoreStoredSuccess = false;
      } catch {
        ignoreStoredSuccess = true;
      }
      return validUntil;
    } catch {
      return 0;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      pending.delete(controller);
      controller.abort();
    }
  }

  function observeCampusNetwork(onInvalidate?: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    const connection = (
      window.navigator as Navigator & { connection?: EventTarget }
    ).connection;
    const onChange = () => {
      invalidate();
      onInvalidate?.();
    };
    window.addEventListener("online", onChange);
    window.addEventListener("offline", onChange);
    connection?.addEventListener("change", onChange);
    return () => {
      window.removeEventListener("online", onChange);
      window.removeEventListener("offline", onChange);
      connection?.removeEventListener("change", onChange);
    };
  }

  return { checkCampusDownload, observeCampusNetwork };
}

export const { checkCampusDownload, observeCampusNetwork } =
  createCampusDownloadChecker();
