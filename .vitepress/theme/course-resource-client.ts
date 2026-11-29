import { createSSRApp } from "vue";
import { observeCampusNetwork } from "./campus-download-check";
import RepositoryResources from "./components/RepositoryResources.vue";
import { installPrimeVue } from "./primevue";

const roots = document.querySelectorAll<HTMLElement>("[data-resource-root]");
// Keep the tab's cached approval in sync even on MPA pages without a file list.
if (!roots.length) observeCampusNetwork();
for (const root of roots) {
  const json = new TextDecoder().decode(Uint8Array.from(atob(root.dataset.files ?? ""), (value) => value.charCodeAt(0)));
  const files = JSON.parse(json);
  const app = createSSRApp(RepositoryResources, {
    files,
    repoId: root.dataset.repoId,
    builtCommit: root.dataset.builtCommit,
    builtTreeSha: root.dataset.builtTreeSha,
  });
  installPrimeVue(app);
  app.mount(root);
}
