import tailwindcss from "@tailwindcss/vite";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { siteOrigin } from "./theme/course-location";
import { decoratePage, pageMetadata } from "./theme/site-pages";
import { buildSiteUpdates, renderUpdatesRss } from "./theme/site-updates";
import { defineConfig } from "vitepress";
import { generateSidebar } from "vitepress-sidebar";
import {
  courseCatalogDeliveryPlugin,
  getCourseCatalogDirectory,
  prepareCourseCatalogBuild,
  publishPreparedCourseCatalog,
} from "./theme/course-catalog-delivery";
import type { ConfigEnv } from "vite";
import { coursePageBuildPlugin } from "./theme/course-page-build";

// https://vitepress.dev/reference/site-config
export default ({ command }: ConfigEnv) => {
  if (command === "build") prepareCourseCatalogBuild();
  let metadata: ((page: string, title: string) => { title: string; description: string; tags: string[] }) | undefined;
  return defineConfig({
    title: "薪火笔记社",
    lang: "zh-CN",
    sitemap: { hostname: siteOrigin },
    transformHtml(html, _file, ctx) {
      metadata ??= pageMetadata(getCourseCatalogDirectory());
      if (ctx.page === "404.md") {
        // VitePress deliberately emits an empty #app on 404, even in MPA mode.
        html = html.replace('<div id="app"></div>', () => `<div id="app">${ctx.content}</div>`);
      }
      return decoratePage(html, metadata(ctx.page, ctx.title));
    },
    description:
      "用一门笔记改变一门课，期末考研竞赛科研社团都涉及的超好用HIT笔记网站！",
    head: [
      ["link", { rel: "icon", href: "/logo.png" }],
      ["link", { rel: "alternate", type: "application/rss+xml", title: "薪火笔记社更新订阅", href: "/feed.xml" }],
      ["link", { rel: "stylesheet", href: "/assets/style.css?v=21" }],
      ["script", { type: "module", src: "/assets/site.js?v=21" }],
      ["script", { type: "module", src: "/assets/course-resource.js?v=21" }],
    ],
    buildConcurrency: 8,
    vite: {
      plugins: [
        tailwindcss(),
        coursePageBuildPlugin(),
        courseCatalogDeliveryPlugin(),
      ],
    },
    async buildEnd(siteConfig) {
      const rss = renderUpdatesRss(buildSiteUpdates());
      await writeFile(resolve(siteConfig.outDir, "feed.xml"), rss, "utf8");
      await mkdir(resolve(siteConfig.outDir, "updates"), { recursive: true });
      await writeFile(resolve(siteConfig.outDir, "updates/rss.xml"), rss, "utf8");
      await publishPreparedCourseCatalog(siteConfig.outDir, siteConfig.mpa ?? false);
      await copyFile(resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs"), resolve(siteConfig.outDir, "assets/pdf.worker.min.js"));
    },
    themeConfig: {
      // https://vitepress.dev/reference/default-theme-config
      search: {
        provider: "local",
        options: {
          miniSearch: {
            options: {
              tokenize: (text: string, fieldName?: string | undefined) =>
                Array.from(
                  new Intl.Segmenter("cn", { granularity: "word" }).segment(
                    text,
                  ),
                )
                  .filter((segment) => segment.isWordLike)
                  .map((segment) => segment.segment),
            },
          },
        },
      },

      nav: [
        { text: "主页", link: "/" },
        { text: "课程中心", link: "/courses/", activeMatch: "/courses/" },
        { text: "笔记", link: "/lessons", activeMatch: "/lessons" },
        { text: "友站和其他资源", link: "/friends", activeMatch: "/friends" },
      ],

      sidebar: generateSidebar([
        {
          resolvePath: "/",
          useFolderLinkFromIndexFile: true,
          useFolderTitleFromIndexFile: true,
          useTitleFromFileHeading: true,
          excludePattern: [
            "parts",
            "docs",
            "README.md",
            "CONTRIBUTING.md",
            "AGENTS.md",
            "CONTEXT.md",
            "team.md",
            "courses",
            "contribute",
            "help",
            "about",
            "privacy",
            "updates",
          ],
        },
      ]),

      footer: {
        message: `Released under the MPL-2.0 license
⚠️ 重要声明：本项目内所有电子教材资源均来源于 Z-Library 公开共享平台，仅作个人学习交流使用，不用于商业牟利。`,
        copyright: "Copyright © 2024-present, 薪火笔记社. CC BY-NC-SA 4.0",
      },

      socialLinks: [
        {
          icon: "github",
          link: "https://github.com/HIT-Fireworks/fireworks-notes-society",
        },
      ],

      logo: "/logo.png",

      editLink: {
        pattern:
          "https://github.com/HIT-Fireworks/fireworks-notes-society/edit/main/:path",
        text: "在 GitHub 上编辑此页面",
      },

      outline: {
        level: "deep",
        label: "本页目录",
      },

      docFooter: {
        prev: "上一篇",
        next: "下一篇",
      },

      lastUpdated: {
        text: "最后更新",
      },

      returnToTopLabel: "返回顶部",
      sidebarMenuLabel: "目录菜单",
      darkModeSwitchLabel: "深色模式",
      lightModeSwitchTitle: "切换到浅色模式",
      darkModeSwitchTitle: "切换到深色模式",
      externalLinkIcon: true,
    },

    lastUpdated: true,
    cleanUrls: true,
    srcExclude: ["README.md", "CONTRIBUTING.md", "AGENTS.md", "CONTEXT.md", "docs/**", "parts/**", ".workspaces/**", ".worktrees/**"],
    markdown: {
      math: true,
    },
  });
};
