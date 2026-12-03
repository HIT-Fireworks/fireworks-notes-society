# 薪火笔记社 🔥

[![Site contract checks](https://github.com/HIT-Fireworks/fireworks-notes-society/actions/workflows/site-checks.yml/badge.svg)](https://github.com/HIT-Fireworks/fireworks-notes-society/actions/workflows/site-checks.yml)
[![License: MPL-2.0](https://img.shields.io/badge/License-MPL%202.0-brightgreen.svg)](https://opensource.org/licenses/MPL-2.0)
[![Content License: CC BY-NC-SA 4.0](https://img.shields.io/badge/Content%20License-CC%20BY--NC--SA%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

> 用笔记改变一门课，期末考研竞赛科研社团都涉及的超好用 HIT 笔记网站！

---

# ⚠️ 重要声明
**本项目内所有电子教材资源均来源于 Z-Library 公开共享平台。**
所有资料仅限个人学习、研究与交流使用，**严禁任何形式的商业使用、售卖与违规传播**。

---

## ✨ 项目简介

薪火笔记社是一个面向哈尔滨工业大学（HIT）学生的开源笔记共享平台，旨在汇聚优质学习资料，帮助同学们更好地掌握课程知识、备战考试与竞赛。

### 特色内容

- 📚 **课内笔记**：微积分、线代、马原等核心课程的复习资料
- 🏆 **竞赛经验**：各类学科竞赛的备赛经验分享
- 📖 **读书笔记**：优质书籍的阅读心得与总结

## 📂 项目结构

```
fireworks-notes-society/
├── .vitepress/          # VitePress 配置
├── .github/workflows/   # 代码变更的契约检查
├── public/              # 静态资源
├── lessons/             # 课程笔记索引
├── <学院或资料分类>/    # 手写 Markdown 课程与资料入口
├── parts/               # 零散片段（开发中）
└── team.md              # 团队成员
```

## 课程中心

`/courses/` 课程中心在构建时聚合完整课程数据，浏览器不会直接加载管理快照。

课程中心提供两种查看模式：

1. **我的教学计划**：先选择培养方案或执行教学计划，再按方案版本或入学年级、培养学院、完整专业身份和学期浏览；方案版本不等同于入学年级；
2. **直接找课程**：按课程名称、课程代码、别名、开课学院、培养学院、推荐学期和资料状态组合检索。

每个课程代码都有稳定的 `/courses/<课程代码>` 页面，展示课程基本信息、覆盖专业与推荐学期，以及唯一资料仓库的完整资料树。没有资料的课程也保留在目录中，方便后续贡献。

检索结果、教学计划卡片和详情标题使用同一套课程属性。只按**完整课程代码**汇总证据，不改教务课名、别名或搜索词；普通课程不加默认标签，不按同名、仓库或 `F` 后缀推测。

| 可见短名 | 什么时候显示 |
|---|---|
| 仅辅修 | 该代码的已收录安排均来自明确的辅修方案。 |
| 主辅共用 | 既有普通培养安排，也有明确的辅修方案安排。 |
| 含辅修 | 确认有辅修安排，但不足以判为仅辅修或主辅共用。 |
| 共用 | 普通安排与“双学位与辅修要求”合设栏目使用同一码；不推断合设栏中的具体身份。 |
| 合设栏目 | 有合设栏目证据，未另行确认普通安排或明确辅修方案。它表示记录出处，不表示学生同时修读两类课程。 |
| 中外合作 | 该代码的全部已收录培养安排都属于核实的中外合作办学项目；与普通专业共用的课程不标注。 |
| 必修 | 当前显式配置给 `13SD11200800`，其五条已收录记录均为必修。 |

例如《光学》`22PH22006F` 显示“仅辅修”，同名的 `22PH22010` 不显示标签；`13SD11200800`《光学(双语)》显示两个独立短名“共用”“必修”。判断依据放在用途标签的悬停说明中，不放进胶囊。

额外属性在 [`config/course-attributes.v1.json`](config/course-attributes.v1.json) 的 `byCourseCode` 中按完整码配置。去掉首尾空白后，每项必须是 **2–4 个汉字**；不接受标点、斜杠、省略号或内部空格，也不把长说明截短。培养用途在前，其后为自动判定的“中外合作”，配置项最后按数组顺序去重；配置不能强行赋予“中外合作”。不合格项不显示，构建警告指出代码和从零起的数组下标；执行 `bun test scripts/course-attributes.test.mts` 可校验实际配置，存在错误会失败。无有效标签时不留占位。

“中外合作”按培养方案专业名精确核对，仅兼容中英文括号。当前第 7 代名单为：化学、数学与应用数学、应用物理学、大数据管理与应用、电气工程及其自动化、生物技术、智慧建筑与建造的“（中外合作）”方案，环境生态工程的“（鲍曼合作办学）”方案，以及工业设计、数字媒体艺术、建筑学的“（合作办学）”方案。普通“国际经济与贸易”、外语专业、派出交流班或未知项目不会因名称涉外获标；新项目须核实后加入名单。`22CC22010C` 显示“中外合作”，但仍独立绑定原资料仓，0 文件不会变成有资料。

当前数据包含 4,613 份培养方案及执行教学计划、16,436 个课程代码描述、226,560 条原始记录，其中 224,601 条有代码课程安排按计划 ID 完整保存在数据包中。没有代码的原始记录仍完整保留在管理数据中。

课程目录维护：

- 课程与仓库关系：`data/repository-manifest.no-collection.v4.json` 及同目录 `.fireworks-json` 分片；
- 文件权威来源：各资料仓库当前 commit 的真实 Git Tree；主站不维护文件清单；
- Git Tree 规范化：`.vitepress/theme/resource-tree.ts`；
- 构建缓存：`scripts/build-resource-tree.mts`，输出按 `repoId + commit + treeSha` 版本化的完整树；
- 聚合逻辑：`.vitepress/theme/course-catalog.ts`；
- 中心组件：`.vitepress/theme/components/CourseExplorer.vue`；
- 课程详情组件：`.vitepress/theme/components/CourseDetail.vue`；
- 数据契约测试：`bun run test:courses`；
- 完整构建：`bun run docs:build`。

刷新时从资料仓固定 commit 读取真实 Git Tree；构建期只校验并消费已提交的完整 Tree 缓存，不访问 GitHub，再生成完整 SSG 首屏。浏览器 hydration 复用 SSG 快照；水合后只检查仓库 head，commit 变化时才后台加载新 Tree。`repository-resources.json` 已删除，运行时不依赖 Registry 文件清单。

## 资料入口与旧页面

`/lessons` 和保留的手写导航页按“页面 → 资料仓库 ID”范围展示仓库 Tree；该映射不包含文件路径、大小或课程级文件归属。下载固定到快照 commit，软件包和多文件文档保留实际相对路径。

课程目录和文件列表对校外开放。点击文件下载时，本站会检查当前浏览器能否访问校园网资源；通过后才显示下载线路，结果在当前标签页中最多复用 5 分钟。未通过时可连接校园网或能访问校内资源的校园 VPN 后重试。此检查仅适用于本站下载入口，不改变公开 GitHub 资料仓库的访问权限。

## 🛠️ 技术栈

- **框架**：[VitePress](https://vitepress.dev/) - Vue 驱动的静态站点生成器
- **样式**：[Tailwind CSS](https://tailwindcss.com/) + [PrimeVue](https://primevue.org/)
- **部署**：EdgeOne 自动生产部署；GitHub Actions 仅保留 PR 代码契约检查及手动验收，不重复构建并部署 GitHub Pages。
- **包管理 / 运行时**：Bun

## 仓库维护与资料分类

当前生产管理工具位于 [fireworks-repos-management-v2](https://github.com/HIT-Fireworks/fireworks-repos-management-v2)，权威数据位于 [fireworks-course-registry-v2](https://github.com/HIT-Fireworks/fireworks-course-registry-v2)。主站中的旧 Python 管理器、旧 TUI、迁移计划和版本化历史审计仅作为历史实现与证据，不应用于修改当前数据。

资料直接归属仓库，不再维护资源组实体。每个完整课程代码只归属一个资料仓；共享文件关联的课程不能拆到不同仓库。维护边界需要分开时拆仓，不以仓内资源组代替。

资料使用预设中文分类：`教材/`、`笔记/`、`课件/`、`试卷/`、`作业/`、`实验/`、`软件/`、`教程/`、`模板/`、`项目/`、`其他/`。只创建有实际文件的分类，不添加空目录占位文件。维护者不得自行新增根级分类；确有新分类需要时，先统一修改管理规则。仓库根目录仅保留 README、LICENSE、repository.toml 和必要配置；软件包、代码项目、多文件文档在分类内保留完整结构。

受控仓库集合与课程绑定以同步的 Registry 快照为准；当前快照完整维护 3,857 个原始文件（9,159,380,782 字节）的迁移来源证据，现行文件以各资料仓真实 Git Tree 为准。资料及模板仓不运行独立 CI；Registry 集中核验分片、课程绑定、教学计划索引和仓库路由；主站代码检查及管理工具测试只在相应 PR 或手动验收时运行，Windows 包仅按发布 Tag 或手动打包。

```sh
python scripts/validate-registry.py --root .
bun run test:courses
bun run docs:build
```

一次性迁移执行器与冻结证据位于 `scripts/complete-repository-cutover.py` 和 `data/repository-flat-migration/`，不是日常内容管理入口。

### Registry 与主站同步

仓库拆分、合并或课程重新归仓在 Registry 发布后，还必须按 **Registry 快照 → 页面范围 → Git Tree 缓存 → 主站构建** 的顺序发布主站，不能只刷新资料仓 head。主站同步命令只读取 Registry，不修改 Registry 或资料仓，也不复制资料正文：

```sh
# 日常同步；正式发布可把 main 换成 Registry 的完整 commit SHA
python3 scripts/sync-site-registry.py --ref main
# 在课程绑定与页面范围同步完成后刷新 Git Tree
bun scripts/refresh-resource-tree-cache.mts
bun run docs:build
```

同步命令先取得固定 commit，校验 schema、课程绑定、教学计划索引及全部递归分片；在替换旧 manifest 前调用 `scripts/sync-resource-page-repositories.py`，使页面范围能同时读取新旧关系，再原样导入 manifest、topology、仓库路由及依赖分片。`config/resource-page-scopes.v1.json` 保存页面范围的稳定依据，`config/resource-page-repositories.v1.json` 是当前仓库映射；二者与快照一起提交。已有内容寻址分片若发生字节冲突，同步会失败而不是覆盖。

`data/registry-source.v1.json` 记录实际 Registry commit、generation 与三个根输入的 SHA-256；相同输入重复同步不写入时间戳，也不重写未变化文件。构建缓存和公开构建信息携带该来源，避免相同仓库集合下的重新归仓被旧缓存掩盖。公开 `/resource-tree/resource-build-meta.json` 还以 `siteCommit` 标明网站实际构建提交。离线复用已固定的 checkout 时可传入 `--registry-root <路径> --ref <完整 SHA>`。

每日任务先同步 Registry 和页面范围，再比较线上来源、网站 `siteCommit` 与资料仓 head。只要 Registry 输入变化、线上 Registry 来源或网站提交落后，或任一资料仓 head 未部署，就刷新并共同提交快照、页面范围、来源凭据和 Tree 缓存，由 EdgeOne 触发生产构建；已提交输入均无变化而线上仍落后时以空提交重试部署。仅修改手写页面或站点代码后的部署失败也会在每日任务中重试。

## 🚀 快速开始

### 环境要求

- Bun 1.3.12+

### 本地开发

```bash
# 克隆仓库
git clone https://github.com/HIT-Fireworks/fireworks-notes-society.git
cd fireworks-notes-society

# 安装依赖
bun install

# 启动开发服务器
bun run docs:dev

# 构建生产版本
# 验证课程目录数据契约
bun run test:courses

# 构建生产版本（同时生成全部课程详情页）
bun run docs:build

# 预览构建结果
bun run docs:preview
```

## 📝 参与贡献

我们欢迎任何形式的贡献！您可以：

1. **提交笔记**：分享您的课程笔记或学习心得
2. **修正错误**：发现问题可以直接点击页面底部的"在 GitHub 上编辑此页面"
3. **提出建议**：通过 Issue 提出改进建议

### 贡献步骤

1. Fork 本仓库
2. 创建您的特性分支 (`git checkout -b feature/AmazingNotes`)
3. 提交您的更改 (`git commit -m 'Add some AmazingNotes'`)
4. 推送到分支 (`git push origin feature/AmazingNotes`)
5. 开启一个 Pull Request

## 📜 许可证

- **代码**：本项目代码采用 [Mozilla Public License 2.0 (MPL-2.0)](LICENSE) 许可证开源
- **内容**：笔记等文字内容采用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) 许可证

## 🔗 相关链接

- 🌐 [网站主页](https://hit-fireworks.github.io/fireworks-notes-society/)
- 📦 [GitHub 仓库](https://github.com/HIT-Fireworks/fireworks-notes-society)

---

<p align="center">
  <strong>薪火相传，笔记共享</strong><br>
  Made with ❤️ by HIT Fireworks
</p>
