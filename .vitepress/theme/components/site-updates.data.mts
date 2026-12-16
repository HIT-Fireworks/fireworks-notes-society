import { defineLoader } from "vitepress";
import { buildSiteUpdates, type SiteUpdatesData } from "../site-updates";

declare const data: SiteUpdatesData;
export { data };

export default defineLoader({
  load(): SiteUpdatesData {
    return buildSiteUpdates();
  },
});
