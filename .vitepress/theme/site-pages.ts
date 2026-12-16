import type { CourseCatalogDirectory } from "./course-catalog-delivery";
import { siteOrigin } from "./course-location";

const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const brand = "薪火笔记社";
export function pageMetadata(directory: CourseCatalogDirectory) {
  const byCode = new Map(directory.courses.map((course) => [course.code, course]));
  const count = directory.courses.length.toLocaleString("zh-CN");
  return (page: string, fallbackTitle: string) => {
    const path = `/${page.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "")}`;
    const code = path.match(/^\/courses\/([^/]+)$/)?.[1];
    const course = code && byCode.get(decodeURIComponent(code));
    let name = fallbackTitle.split(" | ")[0] || brand;
    let description = `${name}的课程笔记、教学资料与复习资源。`;
    if (course) {
      name = `${course.name} · ${course.code}`;
      description = [name, course.offeringColleges.slice(0, 2).join("、"), course.terms.slice(0, 2).join("、"),
        course.fileCount ? `${course.fileCount} 个资料文件` : "暂无资料，可提交资料线索", "查看教学计划与课程安排。"].filter(Boolean).join(" · ");
    } else if (path === "/") {
      name = "哈尔滨工业大学课程与学习资料";
      description = `按课号、课程名称或教学计划查找 ${count} 门哈工大课程，浏览笔记与复习资料。`;
    } else if (path === "/courses/") {
      name = "课程中心";
      description = `检索 ${count} 门课程、${directory.plans.length.toLocaleString("zh-CN")} 份教学计划，按年级、学院、专业与学期查看课程。`;
    } else if (path === "/friends/") {
      name = "友站与其他资源"; description = "发现与哈工大相关的学习资源和开放项目。";
    } else if (path === "/lessons/") {
      name = "全部资料"; description = "查找课程笔记、教材、作业、课程设计和专题资料。";
    } else if (path === "/contribute/") {
      name = "参与贡献与投稿指南"; description = "无需本地 Git，直接通过网页上传课程笔记、试卷、课件或提交教学安排与网页纠错。";
    } else if (path === "/help/") {
      name = "使用帮助与常见问题"; description = "解答找不到课、两套教学计划区别、校园网下载原因以及免 Git 投稿流程。";
    } else if (path === "/about/") {
      name = "关于薪火笔记社"; description = "了解薪火笔记社的数据来源、开源架构、贡献者致谢与许可协议。";
    } else if (path === "/privacy/") {
      name = "隐私说明与版权反馈"; description = "说明本站本地偏好存储、网络访问边界、内容许可与非公开版权下架反馈渠道。";
    } else if (path === "/updates/") {
      name = "近期更新与 RSS 订阅"; description = "查看最新课程资料仓库更新、教学计划修订记录并订阅 RSS。";
    } else if (path === "/404") {
      name = "未找到页面"; description = "找不到课程？核对课号、搜索课程或报告缺失链接。";
    } else if (name === brand) {
      name = decodeURIComponent(path.split("/").filter(Boolean).at(-1) ?? brand);
      description = `查找${name}相关学习资料和课程笔记。`;
    }
    const title = `${name} | ${brand}`;
    const url = new URL(path, siteOrigin).href;
    const og = { title, description, type: "website", url, site_name: brand, locale: "zh_CN", image: `${siteOrigin}/logo.png` };
    const tags = [path === "/404" ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${escape(url)}">`,
      ...Object.entries(og).map(([key, value]) => `<meta property="og:${key}" content="${escape(value)}">`),
      '<meta name="twitter:card" content="summary">', `<meta name="twitter:title" content="${escape(title)}">`,
      `<meta name="twitter:description" content="${escape(description)}">`, `<meta name="twitter:image" content="${siteOrigin}/logo.png">`];
    return { title, description, url, tags };
  };
}

export function decoratePage(html: string, metadata: { title: string; description: string; tags: string[] }) {
  return html.replace(/<title>.*?<\/title>/s, () => `<title>${escape(metadata.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${escape(metadata.description)}">`)
    .replace("</head>", () => `${metadata.tags.join("\n    ")}\n  </head>`);
}
