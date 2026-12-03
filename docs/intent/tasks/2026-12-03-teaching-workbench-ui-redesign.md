# TASK-2026-12-03-teaching-workbench-ui-redesign — 教学工作台 UI/UX 设计与编码计划

Type: feature（前端表现层重构）  
Tier: T2（多页面、多组件、响应式与可访问性；不改变后端、存储和课程计算契约）  
Tooling: repo-native  
Risk: medium（入口理解成本、移动端溢出、FOCUS 状态误显、视觉回归）  
Design status: draft（未经人工批准）  
Implementation: implemented  
Verification: passed（本地记录，待人工复核）  
Evidence: unknown（命令与结果见 §9，未由用户标记 valid）

## 0. 给编码智能体的强制说明

开始编码前必须主动使用并阅读：

- `/skill:openai-frontend-design`
- `/skill:astra-frontend-design`

如果运行环境不支持上述 skill 命令，必须在实现记录中说明，并继续遵循本文件与仓库现有 `docs/frontend.md`、`frontend/src/components/Layout/README.md`。

本任务是 UI/UX 重构，不是新增课程算法，也不是改版存储协议。禁止：

- 改动 `CONTRACT-teaching-local-v1`、旧引导 session key、复习卡 ID 或路由契约；
- 重写 `runMaze`、`runRoundRobin`、`selectLearningAction`、复习调度器；
- 把教学作答写入 Agent memory、旧版导出或 Gateway；
- 在 FOCUS 中恢复任何 AI 表面；
- 添加 UI kit、图标库或无必要依赖；
- 以截图/静态 mock 代替真实页面实现；
- 用动态 Tailwind class 拼接颜色或尺寸；
- 将“正确作答”“使用提示”“课程完成”“独立证据”混为同一个视觉状态。

## 1. 产品与页面定义

### 1.1 总体目标

让用户能快速回答三个问题：

1. 我现在应该做什么？
2. 我正在观察什么？
3. 这次作答留下了什么可信证据？

### 1.2 页面工作句

| 页面 | 唯一主工作 | 次要工作 |
|---|---|---|
| `/home` | 继续一个明确的下一步 | 直接选题、学习记录、旧引导 |
| `/learning/lesson/:lessonId` | 完成当前实验步骤并理解反馈 | 查看历史作答、提示、进入下一步 |
| `/learning/dashboard` | 回看学习记录并继续下一课 | 任务板、笔记、复习、知识地图 |
| `/knowledge/graph` | 查看课程关系和证据状态 | 回到课程或开始到期回想 |
| `/learning/guided` | 继续旧的 Agent 引导会话 | 查看阶段、代码和对话 |
| `/workspace` | 编码、运行、提交和复盘 | 面板布局、题目、教练 |

### 1.3 页面类型

全部属于 console / learning workspace：不使用营销 Hero，不增加全屏 banner，不把控制区推到首屏以下。

## 2. 视觉语言

采用 measured console language，所有新增或修改的视觉值优先来自 `/skill:openai-frontend-design` 的测量规范，不自行猜测。

### 2.1 核心 token

| 角色 | 值 |
|---|---|
| canvas | `#F9FAFD` |
| surface | `#FFFFFF` |
| card hairline | `#E6E9EF` |
| divider | `#DEE2E9` |
| outline | `#D1D7E2` |
| primary text | `#111317` |
| secondary text | `#535B6B` / `#707889` |
| accent | `#5B58FF` |
| success | `#0DA740` |
| danger | `#D92D20` |
| card radius | `18px` |
| section radius | `24px` |
| pill radius | `999px` |
| resting shadow | none |
| hover shadow | `0 12px 28px rgb(11 12 15 / .042)` |
| body text | `14px / 20px`, tracking `.4px` |
| section title | `20px / 30px`, weight `600`, tracking `.5px` |
| page title | `28px / 36px`, weight `600` |
| action height | `36px`; touch target至少 `44px` |

不得引入渐变文字、玻璃拟态、霓虹光、闲置循环动画或第二品牌色。

### 2.2 组件规则

- 页面分区用白色 surface + 1px hairline；不要用 resting shadow 分层。
- 操作按钮使用 pill；卡片使用 18px；大区块使用 24px。
- 图标沿用现有 `lucide-react`，保持 currentColor、单线条、20/18/14px 尺寸层级；本任务不增加图标依赖。
- hover 只改变 `color`、`background-color`、`border-color`、`transform`、`box-shadow`、`opacity`，不使用 `transition: all`。
- 每个页面只保留一个 primary action；其余为 outline 或 text action。
- 功能状态必须同时有文字、形状或图标，不得只依赖颜色。

## 3. 信息架构与页面方案

### 3.1 学习首页

结构：

```text
页面标题
└─ 下一步任务主卡
   ├─ 课程 / 题目名称
   ├─ 当前步骤与最近更新时间
   ├─ 一句真实推荐理由
   └─ [继续学习] 主按钮
└─ 学习进度摘要
   ├─ 当前课程步骤数
   ├─ 已保存证据数
   └─ 下一张复习卡
└─ 快速入口
   ├─ 直接选题
   ├─ 学习记录
   └─ 引导式学习
└─ 到期复习单卡
```

约束：继续复用 `selectLearningAction()`；首页不读取或写入草稿、聊天和复习实体；FOCUS 时只显示回到编辑器，AI 入口保持 disabled。

建议组件：

```text
frontend/src/components/Teaching/LearningNextAction.tsx
frontend/src/components/Teaching/LearningProgressSummary.tsx
frontend/src/components/Teaching/ReviewDueCard.tsx
frontend/src/components/Teaching/QuickEntryGrid.tsx
```

### 3.2 课程页

桌面布局：左侧步骤 rail，右侧实验区。移动端：顶部横向步骤进度，实验区单栏。

```text
课程标题 / 返回首页
└─ 步骤 rail 或移动进度条
└─ 当前步骤 header
   ├─ 标题
   ├─ 学习目标
   └─ 提示入口
└─ 实验 panel
   ├─ 图示 / 动画
   ├─ 输入与主要操作
   ├─ 当前反馈
   └─ StepControls
└─ Evidence panel
   ├─ 首答
   ├─ 最后一答
   └─ 提示 / 揭示状态
└─ 下一步 footer
```

建议组件：

```text
frontend/src/components/Teaching/TeachingPageFrame.tsx
frontend/src/components/Teaching/LessonProgressRail.tsx
frontend/src/components/Teaching/LessonStepHeader.tsx
frontend/src/components/Teaching/EvidencePanel.tsx
frontend/src/components/Teaching/AttemptHistory.tsx
```

组件只展示页面传入的纯计算快照，不重新计算 BFS、调度或复习逻辑。

### 3.3 学习记录与关系图

- Dashboard 只保留一个「继续内置课程」入口。
- 任务板、笔记、原复习队列不删除、不迁移、不复制。
- 关系卡统一使用 Evidence 状态：
  - `暂无可用记录`
  - `已接触`
  - `有提示`
  - `有独立证据`
  - `待复习`
- 关系卡推荐理由只能来自真实结构化记录；没有证据时只写「已到期」或「暂无可用记录」。

### 3.4 Guided / Workspace 接合

- `/learning/guided` 保留现有 Agent 会话、代码和阶段状态。
- `/workspace` 保留三栏布局、Monaco、ChatPanel、FOCUS 与复盘行为。
- 只统一学习区标题、导航 active 状态、返回路径和状态样式，不重写编辑器或聊天布局。

## 4. 状态矩阵

每个页面实现并测试以下状态：

| 区域 | 必须状态 |
|---|---|
| 首页主卡 | 新用户、继续课程、继续引导、FOCUS、到期复习、存储不可读 |
| 课程页 | 初始、已输入、提交中、本地保存失败、错误反馈、正确反馈、提示、揭示、已完成 |
| 复习卡 | 未到期、到期未作答、已作答未评分、已评分、轮次冲突、Workspace 冲突 |
| Dashboard | Agent 离线、本地数据可用、无课程记录、课程进行中、课程已完成 |
| 导航 | rest、hover、focus-visible、active、disabled |
| 动画 | 默认暂停、播放、暂停、末帧、重置、页面隐藏、reduced motion |

## 5. 响应式与无障碍验收

必须验证：

- 1440×900、1024×768、768×1024、390×844、320×800；
- 浅色、深色、`prefers-reduced-motion: reduce`；
- `document.documentElement.scrollWidth === clientWidth`；
- Tab 键完整经过所有交互控件；
- focus-visible 清晰可见；
- 触摸目标至少 44px；
- 按钮使用真实 `<button>`，链接使用真实 `<a>`；
- 表单错误使用 `aria-invalid` / `aria-describedby`，输入内容保留；
- 反馈使用 `role="status"` 或 `role="alert"`，不靠 toast 隐藏失败；
- 课程步骤切换不造成主要内容跳动；
- 不拦截输入控件的左右键和页面快捷键。

## 6. 编码分阶段计划

### P0：设计冻结

修改：本文件、必要的 `docs/frontend.md` 与 Layout README。

产出：token、页面工作句、状态矩阵、组件接口、验收清单。

不写生产代码。

### P1：首页视觉改造

修改：

```text
frontend/src/pages/LearningHomePage.tsx
frontend/src/pages/LearningHomePage.test.tsx
frontend/src/components/Teaching/*
frontend/src/index.css（仅复用/补充 token）
```

实现：主任务卡、进度摘要、到期卡、快速入口、所有状态和响应式布局。

### P2：课程页视觉改造

修改：

```text
frontend/src/pages/TeachingLessonPage.tsx
frontend/src/features/teaching/TeachingReviewView.tsx
frontend/src/features/teaching/Figures.tsx
frontend/src/features/teaching/StepControls.tsx
frontend/src/components/Teaching/*
```

实现：步骤 rail、实验 panel、EvidencePanel、AttemptHistory、统一 footer；算法和存储服务不动。

### P3：Dashboard 与关系卡统一

修改：

```text
frontend/src/pages/LearningSpacePage.tsx
frontend/src/pages/KnowledgeGraphPage.tsx
frontend/src/pages/LearningSpacePage.teaching.test.tsx
frontend/src/pages/KnowledgeGraphPage.teaching.test.tsx
```

实现：课程继续入口、关系证据状态、复习卡视觉统一；保留原任务板、笔记、导入导出。

### P4：导航和 Guided / Workspace 接合

修改：

```text
frontend/src/components/Layout/AppShell.tsx
frontend/src/components/Layout/Sidebar.tsx
frontend/src/components/Layout/MobileTabBar.tsx
frontend/src/pages/GuidedLearningPage.tsx
frontend/src/components/Layout/README.md
```

实现：统一学习区导航、标题和状态；保留 FOCUS、网关非阻塞、Workspace 面板契约。

### P5：验收与发布

```bash
cd frontend
npx tsc --noEmit
npm run lint
npm test
npm run build
```

浏览器验收：真实静态资源页面、所有核心路由、上述五个 viewport、浅色/深色/reduced-motion、键盘路径、loading/empty/error/success。

桌面验收：现有 `desktop/scripts/verify-ui.mjs` 和 `verify-packaged-python.mjs`，不提交 `dist/`、数据库、截图或临时 QA 目录。

## 7. 建议提交拆分

```text
1. docs(teaching): define measured learning workbench design
2. refactor(teaching-ui): extract shared teaching presentation components
3. feat(teaching-home): redesign next-action learning home
4. refactor(teaching-lesson): unify lesson progress and evidence UI
5. refactor(learning-records): align dashboard and relation cards
6. test(teaching-ui): cover responsive and state matrix
7. chore(release): verify macOS Apple Silicon package
```

## 8. 编码智能体交付要求

编码智能体必须在最终报告中说明：

- 实际使用了 `/skill:openai-frontend-design` 和 `/skill:astra-frontend-design`；
- 哪些 token 来自 measured design language；
- 哪些设计值是 derived，并说明最近的参考组件；
- 哪些页面状态已测试，哪些未验证；
- 真实浏览器截图和键盘走查结果；
- 未改变的路由、存储、Agent、FOCUS 和课程计算契约；
- `tsc`、lint、Vitest、build 和桌面 smoke 的实际命令与退出码。

本计划不授予 `approved` 状态。实现前需先确认本文件范围；设计或范围变化必须追加记录，不能静默漂移。

## 9. 实现记录（2026-12-03）

### 9.1 技能与依据

- 本环境没有 `/skill:openai-frontend-design` 与 `/skill:astra-frontend-design` 这两个 skill（技能注册表中不存在），因此没有执行它们。实现依据为：本文件、`docs/frontend.md` §3.0、`frontend/src/components/Layout/README.md`，以及仓库现有的 `lucide-react`、Button/PageShell 原语。
- 视觉值：canvas `#F9FAFD`、surface `#FFFFFF`、hairline `#E6E9EF`、divider `#DEE2E9`、outline `#D1D7E2`、ink `#111317` / `#535B6B` / `#707889`、accent `#5B58FF`、success `#0DA740`、danger `#D92D20`、card 18px、section 24px、pill 999px、body 14/20、section title 20/30、page title 28/36、action 36px（触屏 44px）、hover shadow `0 12px 28px rgb(11 12 15 / .042)` 全部来自本文件 §2.1，落在 `index.css` 的 `--teach-*` 与 `tailwind.config.ts` 的 `teach.*`。
- 派生值：暗色 `--teach-*` 取现有 desk 深色值（canvas `#0B0C0E`、surface `#121417`、hairline `#292D33`、accent `#9A96FF`），因为本文件未给暗色数值；页头图标底块 40px 沿用现有 36px 方块的最近比例；步骤 rail 224px 宽来自左侧导航 248px 与内容最小宽度的折中。没有新增渐变、玻璃、霓虹或第二品牌色。

### 9.2 落地组件与页面

- 新增 `frontend/src/components/Teaching/`：`LearningNextAction`、`LearningProgressSummary`、`ReviewDueCard`、`QuickEntryGrid`、`TeachingPageFrame`、`LessonProgressRail`、`LessonStepHeader`、`EvidencePanel`、`AttemptHistory`、`EvidenceStatusBadge`、`RelationEvidenceCard`。
- `/home`：主任务卡 + 学习进度摘要 + 快速入口 + 到期复习单卡；只有一个 primary action；FOCUS 下题库/引导入口 disabled 并在文案里说明原因；存储不可读时保留 `role="alert"` 原值提示。
- `/learning/lesson/:lessonId`：桌面步骤 rail + 实验 panel + 证据 panel；移动端顶部横向进度；证据面板分离「已保存作答 / 提示或解析 / 课程完成」；步骤仍只能靠已保存尝试推进。
- `/learning/dashboard`：页标题改为「学习记录」，保留原任务板、笔记、复习队列与唯一「继续内置课程」入口。
- `/knowledge/graph`：关系卡改为共享 `RelationEvidenceCard` + `EvidenceStatusBadge`，标签和理由仍只来自 `deriveRelationEvidence`。
- `/learning/guided`、`/workspace`：未重写聊天、Monaco、面板或 FOCUS 逻辑；导航 active 规则统一到 `components/Layout/navRoutes.ts`。
- 首页进度快照由 `buildLearningActionInput` 增加可选 `progress` 字段生成；选择器 `selectLearningAction` 的优先级与返回值未变。

### 9.3 未改变的契约

- `CONTRACT-teaching-local-v1`、teaching storage key、复习卡 ID、路由与引导 session key 未改。
- `runMaze`、`runRoundRobin`、`selectLearningAction` 的决策顺序、复习调度器与 `deepTutorScheduler` 未改。
- 教学作答仍只写本机 teaching record；没有写入 Agent memory、旧版导出或 Gateway。
- FOCUS 行为未改：首页 AI 入口 disabled，课程页、Workspace、ChatPanel 的既有约束保持。

### 9.4 验证命令（2026-12-03 UTC 09:2x–09:33）

| 命令 | 目录 | 退出码 | 结果 |
|---|---|---|---|
| `npx tsc --noEmit` | `frontend/` | 0 | 通过 |
| `npm run lint` | `frontend/` | 0 | 通过 |
| `npm test` | `frontend/` | 0 | 61 个测试文件、426 个测试通过 |
| `npm run build` | `frontend/` | 0 | `dist/` 构建成功 |
| `npm run package:mac:arm64` | `desktop/` | 0 | 重新打包 0.2.5 arm64（未提交 `dist/`、DMG/ZIP） |
| `node scripts/verify-ui.mjs` | `desktop/` | 0 | 8 routes、dashboard modes、FOCUS、notebook、provider key、platform login、theme、390px |
| `node scripts/verify-packaged-python.mjs` | `desktop/` | 0 | 隔离 profile、FOCUS、失败/通过 Python 样例、托管服务关闭 |
| `python3 scripts/check-docs-links.py` | 仓库根 | 0 | 39 links / 85 id references |

`verify-ui` 在重打包刚结束时第一次以「应用未正常退出」失败：脚本只等 15s，Electron 关闭超过该上限；同一构建立即重跑退出码 0，未改代码，记录为关闭竞态。

浏览器验收（headless WebKit + `vite preview`，真实构建资源）：`/home`、`/learning/lesson/bfs-foundations`、`/learning/dashboard`、`/knowledge/graph`、`/workspace`、`/learning/guided` 在 1440×900、1024×768、768×1024、390×844、320×800 下 `document.documentElement.scrollWidth === clientWidth`（0 溢出）。Tab 走查覆盖侧栏 6 个链接、主题/折叠按钮、首页主操作与 3 个快速入口、课程页提示与迷宫格子；`focus-visible` 计算样式为 `solid 2px`。深色主题计算值：card/section `rgb(18, 20, 23)`、primary button `rgb(245, 246, 248)`。

### 9.5 状态覆盖

- Vitest 覆盖：首页新用户、继续课程、继续引导、FOCUS、到期复习、存储不可读；课程页初始/已输入/错误反馈/正确反馈/提示/揭示/已完成/本地保存冲突/工作区切换/复习卡到期与重复评分；表单错误设置 `aria-invalid`/`aria-describedby` 且保留输入；关系图独立证据、待复习、暂无可用记录；Dashboard 继续课程；导航在 `/learning/dashboard` 的 active。
- 浏览器走查覆盖：浅色/深色、五个 viewport、键盘路径、课程步骤切换、到期复习卡、关系卡。
- 仅单元测试、未做浏览器复验：FOCUS 首页（需要 store 状态注入）、保存失败横幅、reduced-motion 下隐藏自动播放、复习轮次冲突。这些都是既有逻辑，未在本任务重写。

### 9.6 已知限制

- 桌面 `verify-ui` 使用重新打包的本地构建；`dist/**`、截图与临时 profile 未提交。
- 该记录不授予 `approved`；`Verification` 的通过只表示命令已在本机执行，`Evidence` 仍为 `unknown`，等待人工复核。

