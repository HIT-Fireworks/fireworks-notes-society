export interface CampusDownloadProbeConfig {
  readonly version: string;
  readonly requiredSuccesses: number;
  readonly imageTimeoutMs: number;
  readonly totalTimeoutMs: number;
  readonly groups: readonly { readonly urls: readonly string[] }[];
}

// Bump version when changing the independent groups or the required vote count.
export const campusDownloadProbes: CampusDownloadProbeConfig = {
  version: "zb-m01-m07-v1",
  requiredSuccesses: 1,
  imageTimeoutMs: 4_000,
  totalTimeoutMs: 9_000,
  groups: [
    {
      // One domain, one vote: M01 first, then M07 as its standby.
      urls: [
        "https://zb.hit.edu.cn/images/help/jiaocheng/50613/e328320598801a8337ec5c029d5e30d5.png",
        "https://zb.hit.edu.cn/upload/hit/image/2020-01-14/14013633700.png",
      ],
    },
  ],
};
