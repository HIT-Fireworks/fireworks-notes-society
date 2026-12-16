# 参与贡献指南

感谢您有兴趣为薪火笔记社做出贡献！如果只想提交课程笔记、试卷或纠错，**无需安装本地 Git**，可直接阅读站内 [零基础投稿指南（/contribute/）](https://fireworks.jwyihao.top/contribute/)。

## 🌟 贡献方式

### 1. 提交笔记内容

我们欢迎各类课程笔记，包括但不限于：

- 课内课程笔记
- 考试/考研复习资料
- 竞赛经验分享
- 读书笔记

### 2. 改进现有内容

- 修正笔记中的错误
- 完善笔记内容
- 改进排版和格式

### 3. 技术贡献

- 修复网站 Bug
- 改进网站功能
- 优化用户体验

## 📋 贡献流程

### 快速方式（适合小修改）

1. 在网站任意笔记页面底部点击"在 GitHub 上编辑此页面"
2. 在 GitHub 网页编辑器中修改内容
3. 提交 Pull Request

### 标准流程

```bash
# 1. Fork 本仓库

# 2. 克隆您 fork 的仓库
git clone https://github.com/YOUR_USERNAME/fireworks-notes-society.git
cd fireworks-notes-society

# 3. 创建并切换到新分支
git switch -c feature/your-feature-name

# 4. 安装依赖
bun install

# 5. 启动开发服务器
bun run docs:dev

# 6. 进行修改...

# 7. 提交更改
git add .
git commit -m "描述您的更改"

# 8. 推送到您的仓库
git push origin feature/your-feature-name

# 9. 在 GitHub 上创建 Pull Request
```

## 📝 内容规范

### 文件组织

- 笔记按学院分类存放，如 `数学学院/`、`交通科学与工程学院/`
- 每门课程单独创建文件夹
- 每个课程文件夹需要有 `index.md` 作为课程主页
- 中间分组页和实验报告、竞赛、模板等非普通资料分类也可以有 `index.md`
- 手写页面只负责导航，资料目录由关联仓库的 Git Tree 自动生成，不维护 Registry 文件列表。

### 课程页与资料仓库维护

1. 课程身份使用完整课程代码；课程页面为 `/courses/<课程代码>`。
2. 每个课程代码只关联一个资料仓库；文件不与课程建立单独关联。
3. 资料放入预设中文分类（教材、笔记、课件、试卷、作业、实验、软件、教程、模板、项目、其他），不得自行新增根级分类。课程专属资料可用 `资料分类/课程名称/文件`（如 `笔记/复变函数/复习.pdf`）；二级目录用教务课程名称，仅用于浏览。共用资料不按课程复制，可直接放在分类下。软件包与多文件文档在分类内保留必要结构。
4. 保留的手写资料页通过 `config/resource-page-repositories.v1.json` 关联资料仓库范围；该配置不包含文件清单。
5. 更新资料只需提交对应资料仓库。网站通过 Git Tree 构建缓存和热索引自动发现新增、删除和重命名文件；运行 `bun run test:courses` 和 `bun run docs:build` 验收站点改动。

### Markdown 格式

- 使用标准 Markdown 语法
- 数学公式使用 LaTeX 语法，如 `$E=mc^2$`
- 图片统一放置在对应笔记目录下

### 命名规范

- 文件名使用中文或有意义的英文
- 避免使用特殊字符
- 建议格式：`章节名称.md` 或 `知识点.md`

## 🔍 代码规范

在提交代码更改前，请运行格式化：

```bash
bun run format
```

## 💡 提交信息规范

提交信息建议遵循以下格式：

```
<类型>: <描述>

[可选的详细说明]
```

类型包括：

- `feat`: 新功能或新内容
- `fix`: 修复错误
- `docs`: 文档更新
- `style`: 格式调整（不影响代码逻辑）
- `refactor`: 代码重构

示例：

```
feat: 添加高等代数第三章笔记
docs: 更新 README 安装说明
fix: 修复数学公式渲染问题
```

## ❓ 需要帮助？

如果您在贡献过程中遇到任何问题，可以：

1. 在 [GitHub Issues](https://github.com/HIT-Fireworks/fireworks-notes-society/issues) 中提问
2. 查看现有的 Issue 了解常见问题

## 📜 许可声明

提交内容即表示您同意将其以以下许可发布：

- **代码**：MPL-2.0
- **内容**：CC BY-NC-SA 4.0

---

再次感谢您的贡献！🙏
