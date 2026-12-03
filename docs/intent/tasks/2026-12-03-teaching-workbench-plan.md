# TASK-2026-12-03-teaching-workbench-plan — 教学工作台编码实施计划

Type: feature（面向用户的教学与入口改造；不把行为变更归为纯 refactor）  
Tier: T2（P1–P4 基准方案均为浏览器端多模块；公共契约、跨层写入、备份协议或安全边界变更须单独升 T3）  
Tooling: repo-native (omp, 2026-12-03)  
Risk: medium（入口回归、旧数据丢失、教学证据误分级）  
Design status: draft（未经人审，不写成 approved）  
Implementation: implemented（P0–P4 历史实现见 §7；质量审查修复见 §8）  
Verification: passed locally（§8.1；未运行 GitHub Actions）  
Evidence: unknown（§7 的变更前证据为 stale；§8.1 为本轮原始结果，未标记 valid）

## 0. 给编码模型的执行说明

- 本记录给出 P0–P4 的设计与执行顺序，不表示批准、已实现、已验证或 CI 已覆盖。除非任务指令指定阶段，先做 **P0 → P1**；P1、P2 合起来才是第一批可发布教学体验。不要把 P3/P4 的模块一次搭出来，也不要提交空路由、空组件或未来功能开关。
- 先读 [AGENTS.md](../../../AGENTS.md)、[工程协议](../../architecture/engineering-protocol.md)、[SPEC-BTAE](../requirements/SPEC-BTAE.md) 及对应模块规格。实现每个阶段前，在本记录登记该阶段的确切写范围、状态和验收；更新 [前端规格](../../frontend.md) 与受影响的 [布局规格](../../../frontend/src/components/Layout/README.md)、[适配规格](../../deeptutor-adaptation.md)，再动代码。若确实拆成独立变更，再为该变更建任务记录；不拆每个组件一份文档。
- 本文标明「拟新增」的文件和符号是实现目标，不是仓库事实。需要改导出符号时先查 LSP 引用；保留现有框架、React Router、Zustand、Vitest 和设计 token。禁止无关改名、引包、重写状态库、添加网络服务或顺手修无关失败。
- 只改任务声明范围。`.env*`、`data/**`、构建产物、依赖目录和 CI 配置不在写范围。不得访问真实账号 Cookie、模型 Provider 或生产题库作为验收前提。保留用户的本地变更。

## 1. 产品目标、需求与非目标

| 需求 | 可观察结果 |
|---|---|
| `REQ-TEACHING-1` 低门槛入口 | 无需登录、模型、选语言或选模式，一次动作进入内置练习；熟练用户仍一键进入选题，续学比推荐优先。 |
| `REQ-TEACHING-2` 从直观到迁移 | 先预测再验证；看见状态变化后能改输入、找反例、做无提示变式。正确作答、看过讲解、独立做出须可区分。 |
| `REQ-TEACHING-3` 教学图片与动画 | 用静态图解释结构，用可暂停的逐步动画解释变化；可键盘操作、可关闭动效，无模型、无渲染服务也可用。 |
| `REQ-TEACHING-4` 可信反馈 | 本地实验、自评、样例、正式判题及模型推断分别标记；FOCUS 不触发 AI；练习历史不因改入口或停用某模块而丢失。 |
| `REQ-TEACHING-5` 个人关系与复习 | 看见一条知识关系的含义、成立条件、引用证据和反例；到期题先要求回想，不把共现或 AI 建议当成已掌握。 |
| `REQ-TEACHING-6` 跨学科复用 | 用同样的入口、恢复、证据、动画控制和复习流程做时间片轮转实验；不为实验发明 AC 或新顶层入口。 |

**首发范围**：BFS 主题的一条完整离线教学路径，外加现有编码练习直达。不是重做题库、沙箱、模型调用、笔记或同步。P1/P2 的“离线”指应用前端静态资源可用时不依赖 Gateway、Agent、Provider 或 CDN；不承诺未加载过页面的在线部署凭空离线启动，不引入 Service Worker。

## 2. 现状与接入点

| 已有位置 | 已有行为与实施约束 |
|---|---|
| [AppShell.tsx](../../../frontend/src/components/Layout/AppShell.tsx) | `/` 重定向 `/home`；`/home` 现在挂载 `GuidedLearningPage`；`/workspace` 与 `/learning/dashboard` 已存在。网关检查完成前现有根层直接返回加载界面；只增加离线路由不够，必须解除全屏阻塞。Workspace 已识别 `location.state.openPanel`。 |
| [Sidebar.tsx](../../../frontend/src/components/Layout/Sidebar.tsx)、[MobileTabBar.tsx](../../../frontend/src/components/Layout/MobileTabBar.tsx) | 分别维护桌面和移动端入口与活动态；改变 `/home` 语义时两边同改并更新布局规格，保留现有窄屏布局约定。 |
| [useAppStore.ts](../../../frontend/src/stores/useAppStore.ts) | 持有当前题、语言、草稿、运行与提交状态和 FOCUS；`setActiveProblem` 会重置阶段与运行结果，不得把它当作同一题续做的初始化器。 |
| [guidedSession.ts](../../../frontend/src/services/guidedSession.ts) / [GuidedLearningPage.tsx](../../../frontend/src/pages/GuidedLearningPage.tsx) | 已有带版本的本地引导会话和旧 sessionStorage 迁移，含阶段、问题、代码、对话；读取会触发合法旧数据迁移。改路由但不换存储键，也不把原始会话复制到首页或新任务记录。参考[旧会话迁移记录](2026-11-25-guided-session-persistence.md)。 |
| [reviewQueue.ts](../../../frontend/src/services/reviewQueue.ts) / [deepTutorScheduler.ts](../../../frontend/src/services/deepTutorScheduler.ts) | 原练习复盘按 `problemId` 存储，有暂停、到期和历史；继续复用 `newReviewCard`、`reviewCard`、`isReviewCard`，不拿虚构题号塞进原复盘记录。 |
| [LearningSpacePage.tsx](../../../frontend/src/pages/LearningSpacePage.tsx) / [KnowledgeGraphPage.tsx](../../../frontend/src/pages/KnowledgeGraphPage.tsx) | 学习记录、知识图谱和 Agent 掌握路径已有各自入口和来源；当前掌握信息和共现边不能直接标记为教学关系已验证。 |
| [localPythonRunner.ts](../../../frontend/src/services/localPythonRunner.ts) | 本地运行器目前按题 ID 分派，特殊样例才有预期值；课程不接这个运行器、不新增执行用户代码路径。编码入口继续使用现有运行和提交。 |
| [现有 Remotion](../../remotion.md) | 有 `BfsGraph`、`GridBfs` 等可选视频能力，默认关闭。可参考表达方式，不把现有 MP4 当作可单步、可改变输入的教学实验。 |
| [备份导入记录](2026-11-26-workspace-backup-import.md) | 现有 `algocoach-workspace-v1` 对旧集合执行本地优先合并；不可悄悄扩大既有备份内容或上报边界。 |

## 3. 公共设计与数据契约

### 3.1 路由、入口建议与状态所有权

| URL | 归属与行为 |
|---|---|
| `/home` | 新首页；选择并呈现本地建议，不拥有题目草稿和聊天状态。根路径与通配符继续落到 `/home`。 |
| `/learning/lesson/:lessonId` | 内置课程页，`bfs-foundations` 为首个 ID。复习用 `?review=<cardId>`，必须先验证当前工作区、课程归属和到期状态。未知课、无效复习 ID 或未来卡片显示明确原因和返回首页操作，不创建记录。 |
| `/learning/guided` | 将现有引导学习页面迁到此路由，保留完整会话，从首页次级「引导式学习」或「继续引导学习」到达。不是复制页面。 |
| `/workspace` | 保留题目、编辑器与判题。新选题走现有 `openPanel: 'problem'`；继续当前题走 `openPanel: 'editor'`。不得再次选择相同题或覆盖语言、输入和草稿。 |
| `/learning/dashboard`、`/progress`、`/knowledge/graph` | 仍是记录、进度与关系的回看位置；普通课程无需经过这些页面。 |

首页用一个纯选择器 `selectLearningAction(input)`，由调用方提供 `now`，返回可渲染的枚举与稳定 ID；**不在选择器里读存储、改模式、发请求或写日期**。优先级从高到低：① 正在 FOCUS 且有当前题 → 返回专注；② 内置课程有未完进度 → 恢复最近一项（相同时间按 `lessonId` 排序）；③ 有有效旧引导会话 → 恢复引导；④ 当前题已有用户编辑或累计专注时间、且当前会话尚无确定正式完成结果 → 继续当前题；⑤ 有到期复习 → 取最早到期项（平局先原练习笔记、再按业务 ID）；⑥ 新用户或教学数据不可读 → 短练习；⑦ 体验过入门且无下一课 → 编码练习。P1 不得凭空推断过去的历史 AC；匿名点击过题目也不等于有草稿。现有笔记复习跳到 dashboard 的指定条目，定位用已验证的 `problemId`，保留当轮到期判定；不存在时说明并停在复习列表，不能随意打开另一题。首页不要直接渲染全量复习队列。

快捷入口随阶段保留「直接选题」「学习记录」「引导式学习」。FOCUS 中不执行切题、退出专注或进入 AI 的快捷动作；返回编辑仍可用。点击导航不是完成练习、提交答案或提前创建证据。

### 3.2 浏览器本地教学记录 `CONTRACT-teaching-local-v1`

状态只存进 `workspaceStorageKey('algocoach.teaching', workspaceId)`。现有草稿、旧引导式会话、原复盘笔记、题目选择与 Agent 状态继续由原所有者写入，不放进此信封。P1 建最小字段，P2/P3 扩充使用到的字段；已发版格式变更不许复用不兼容定义。

| 字段 | 约束 |
|---|---|
| `version: 1`、`revision: number` | `revision` 从首次写入的 1 开始，成功写入后 +1；读和初始化不写。解析与迁移集中在一个服务，页面不直接访问 Storage。 |
| `lessons[lessonId]` | 存课程定义 `contentVersion`、`stepId`、`status`（`in_progress` 或 `completed`）、`updatedAt`、当前步骤所需的结构化 `draft`，以及 `attemptsByStep`。按 ID 匹配，不按数组索引恢复课程。静态题干、答案、图片与轨迹不存这里。 |
| `attemptsByStep[stepId]` | 只保留当前步骤的 `first` 和 `latest` 有效提交；`attemptNo` 在有效提交时递增。同一次提交若 `first` 与 `latest` 相同，持久层只存一份；支持通过 UI 看清首答和最后一答，不宣称保存全部尝试。 |
| `TeachingAttempt` | 稳定 ID 由 `lessonId`、`stepId`、课程版本和序号按明确分隔规则构成；`kind` 取 `prediction`、`experiment`、`transfer`、`boundary` 或 `recall`；`outcome` 取 `matched`、`not_matched` 或 `observed`；`assistance` 取 `none`、`hint` 或 `revealed`。另记 `answerId` 或规范化结构化值以及 UTC 时间。正式判题和 AI 评价没有对应枚举，继续走原路径。 |
| `reviewCards[cardId]` | P2 开始接入；存 `lessonId`、目标 `relationId`、固定变式 ID、`ReviewCard`、当前轮未评分作答和最近一次评分凭据。`cardId` 由课程和关系稳定确定；同一学习完成命令重试不重置到期时间。 |

- **写入顺序**：用户命令 → 校验当前记录与期望 revision → 纯状态转换 → 单键持久化 → 更新页面已保存状态。答案、完成或评分与相应证据在同一次写入提交。`setItem` 失败时保留当前表单和旧已保存进度，显示「未保存，重试」，不显示已完成/已评分等成功状态。不上报 Cookie、密钥、代码、聊天、隐藏判题数据。
- **双标签页**：监听同工作区的 `storage` 事件刷新首页；练习有未提交编辑时保留输入并提示另一页已更新。提交前发现 revision 已变化则拒绝覆盖，提示重新载入；复习评分还要重新读卡检查本轮 `due`。localStorage 无跨标签原子比较交换，不承诺真正并发写零冲突；不要在此阶段加一套分布式锁或宣称解决该边界。
- **无数据、损坏、未来版本要区分**：空 key 视为新用户。JSON 损坏、当前结构不可恢复、未知未来版本均保留原值，展示「本机进度无法读取」；允许临时试用且明确不保存，不自动重建或清理。未知课程条目不作为续学候选，更新其他课程时原样保留。已知课程版本变化无明确映射时，回到该课第一个有效步骤，保留旧证据但不得当成新版正确证明；此映射随会改变课程内容的任务提交。
- **最小存储**：用户写下自由解释时只保留本页临时输入，不写长期记录；可保存的预测、选择和实验参数必须经各步骤白名单校验。动画播放状态和生成的每一帧不持久化；只保存最近一次显式观察的步序与运行输入。新教学记录 P1–P4 不加入旧版导出、跨设备同步、Agent `/memory/record` 或掌握度分数；需要这些能力时另立 T3 设计。

### 3.3 教学媒体 `MOD-TEACHING-VISUALS`

**每张图回答一个问题，每段动画展示一个状态变化。** 固定结构用静态图；队列推进、图遍历、时间片轮转用基于真实实验轨迹的步进动画。图片不是装饰，动画不是播放完成即掌握。

| 资源 | 交付规则 |
|---|---|
| 静态图 | 优先用 React 渲染 SVG 或语义化 HTML。BFS 用当前迷宫、分层和带权对照图；图和交互共享输入数据，不另存一张容易过期的截图。确需现成图片时随前端打包，登记来源、许可或自制说明、用途和替代文本；禁止远程热链作为学习前提。 |
| 互动演示 | 纯计算返回 `steps: readonly Step[]`，各场景定义自己的 `Step`。播放器只接受步数、当前位置和步进操作；画面从当前 step 派生，不能自己做第二套 BFS 或调度算法。解释、队列和图中高亮引用同一个 step。时间线仅连接有意义的状态。 |
| 视频 | P1–P4 不新增视频渲染调用；继续保留现有可选 Remotion 视频能力。解释性短片后续可单独申请，但不是静态图、实验或回退的实现。禁止 AI 生成待执行的 SVG/JS/TSX、任意 HTML 插入和外部脚本。 |

**组件实施顺序**：P1 先做可达格子预测图与提交后的静态分层图；P2 增加共用 `StepControls` 和 BFS 图动画；P4 复用控件和模式，不共享领域算法。预测图本身不带深度、高亮、不可见答案描述或解析文本；验证后才显示同一输入的状态解释。用户改有效输入后暂停、重算一次、步数归零且作废未提交预测，保留已提交旧证据归属的原输入。非法输入显示就地原因，不计算，不用默认输入伪造成功结果。

**操作规范**：默认停在首帧，不自动播放。提供「上一步 / 下一步 / 播放或暂停 / 重新开始」，当前步和总步数有文字；最后一步自然停，重新开始回首帧并保持暂停。可用键盘 Tab、Enter/Space，步进区域按需处理左右键，不拦截页面或输入控件快捷键。控件按钮有名称和禁用边界；当前节点、访问过、障碍和未达用文字/形状辅助，不只靠颜色。自动播放不为每帧播报，手动步进与结果仍对辅助技术可读。`prefers-reduced-motion: reduce` 下保留所有离散步进，关闭补间并隐藏自动播放；运行中偏好切换要暂停。卸载、换输入、离开页面或失去可见性时清理计时器；恢复时不自行播放。320px 宽、亮暗主题下无横向溢出和遮挡，图仍可读；长解释在图下，不压在图上。

## 4. 分阶段编码清单

### P0 — 锁定现状与验收输入

1. 用 §2 的入口和存储所有权核对当前代码与 LSP 引用；列出 Shell 检查、桌面与移动导航、课程页、旧引导页、推荐入口、复习卡所有调用者，特别核对演示组件不会重新挂载整棵 Workspace。
2. 建立不含用户数据的测试夹具：空工作区；旧引导会话与 workspace 草稿同在；FOCUS 与到期复习同在；非默认工作区；Gateway 请求未决/失败/就绪；坏教学记录与未来版本。为新增行为前需要移动的旧流程先固定现有可观察行为；结构移动与行为变更分别记录。
3. 把各接受条件映射到 §6 的检查，并写当前阶段可改文件和必须复用的出口。只运行现有覆盖对应 surface 的基线，不跑无关栈；产品目标、覆盖计划和已运行证据分开。

### P1 — 新首页、可视化入门和断点续学（`MOD-TEACHING-HOME`）

1. **应用壳**：改 [AppShell.tsx](../../../frontend/src/components/Layout/AppShell.tsx)。让 Sidebar、Routes 和 MobileTabBar 在「检查中 / 网关不可用 / 就绪」下保持同一棵树，检查中变成非阻塞状态提示，失联保留「重新连接」。网关状态变化不能卸载课程或清除答案。联网动作在原题库和判题面板内说明失败；`/api/auth/status`、Cookie 失效提示和 FOCUS/计时行为保留。不要加全局禁止本地访问的检查。
2. **路由与导航**：拟新增 `pages/LearningHomePage.tsx`、`pages/TeachingLessonPage.tsx`，接 §3.1；旧 `GuidedLearningPage` 改挂 `/learning/guided`，保留懒加载与会话恢复。统一桌面与移动文案，「学习」链接回 `/home`，课程与旧引导路由可显示其所属学习区而不增加顶层导航。测试点击、直接刷新、浏览器回退、失效课程 ID。
3. **选择与持久化**：拟新增 `services/teachingHome.ts`、`services/teachingSession.ts`，实现 §3.1、§3.2 此阶段字段。首页读原复盘推荐、旧引导有效会话和现有 store 的最少信息；不要复制旧草稿。若要避免首页触发 guided 懒迁移，抽只读存在性查询复用同一校验；真正进入旧页仍走原迁移函数。恢复编码区域时不调用 `setActiveProblem`；恢复焦点时不新建计时段。
4. **可交付的三分钟练习**：在 `frontend/src/features/teaching/` 放课程数据、固定网格 BFS 纯计算和最小图库组件。用下节的 3×3 夹具：点击或键盘选择「从起点出发，最少恰好走两步才能到的格子」，提交才展示正确格子和层数；再给「重试」和「完成并返回」。不把能绕两步回到原处的起点算进去。「完成」明确指已完成此入门体验，不宣称会用 BFS。加载脚本/资源均来自应用，不调用 Gateway 或模型。P1 单独出版本时不展示未实现的后续步骤。
5. **续学与文案**：预测选择显式更新本地草稿，首次提交、结果、完成时保存状态；回到首页后看到正确的「继续」或「直接选题」。提供存储失败状态、未知课程状态和独立入口。页面不加载 Monaco、Pyodide 或 Remotion 播放器来显示课程图。

### P2 — BFS 完整闭环（`MOD-TEACHING-LESSON`）

1. **课程定义**：在同一 `bfs-foundations` 下加入稳定步骤 `maze-predict`、`maze-trace`、`word-transfer`、`weighted-boundary`、`recap`。P1 若已发布，用显式 `contentVersion` 映射：未完成入门者接原步骤；完成旧单步入门者从 `maze-trace` 继续，保留原预测凭据但不能标记整课完成。课程不存在或前置不足时给具体回看链接，不设通关锁来替代解释。首屏不显算法名作为解题提示；`recap` 查答案和继续走原编码入口，不能直接冒充本课判题。
2. **网格算法与固定验收**：坐标在 UI 一基、内部统一零基；默认起点 `(1,1)`、出口 `(3,3)`、中央 `(2,2)` 为墙、其余通行，四方向相邻、成本 1。队列相同输入按上右下左且首次入队即标记，输出起始快照、每次出队后的队列/新发现节点/层数，出口最短距离 4，距离恰为 2 的集合是 `(1,3)、(3,1)`。支持开关非起终点墙及重置；起点被围困时明确显示不可达，不用 `0` 表达不可达。纯函数覆盖边界、唯一入队、重新运行及不可达。预测以多选集合判等，正确性与点击顺序无关。
3. **轨迹与图片**：实现 §3.3 控件。迷宫图旁只显示当前节点、当前层、队列顺序和这一步改变的内容；步进的高亮和解释从同一快照读取。静态小图解释「队列中先处理浅层」，与动画共用状态；复习页面不得预先展示会泄露答案的高亮。简单动画以离散步骤为主，过渡可选。
4. **迁移题**：`hit → cog` 每次只能改一个字母且中间词来自 `{hit, hot, dot, dog, lot, log, cog}`。让用户选最少变化次数和一条完整候选路线（提交前只展示题意、词表和候选，不写 BFS）；最少 4 次，两条合法最短路线 `hit-hot-dot-dog-cog`、`hit-hot-lot-log-cog` 都接受。至少提供一条违规路线和一条合法偏长路线（例如 `hit-hot-dot-lot-log-cog`，5 次）；区分「这条路不合法」和「合法但不是最短」。候选路线按相邻字符与词表验证；孤立词/无路径返回不可达。首次答错显示具体差异和回看入口，允许自行重试。
5. **反例题**：有向边 `A→B(10)`、`A→C(1)`、`C→B(1)`。并排标注直达 1 步/代价 10 与绕行 2 步/代价 2；提交前只展示边权和题干，不标答案。验证后让用户区分「最少边数」与「最小总代价」；明确 BFS 保证最少边数，等正代价才可据此比较最小总代价，不把这个枚举反例写成通用带权求解器。
6. **提示与完成**：为三道核心题提供两级固定提示（指向要观察的量 → 明确规则或例子），用户主动打开；若露出题目答案记 `revealed`。每题先形成一次有效尝试并看过反馈，允许继续，不用 AI 来解锁；完成只标「学完此课」。独立首答证据不因后面成功改写；用过提示的复习轮不作为无提示迁移证据。在 FOCUS 时不出现任何模型提示通道，不通过课程路由结束原 FOCUS。
7. **到期回想**：完成后为 `bfs-equal-cost-shortest-path` 创建一张卡，初始到期策略由现有调度器生成；同课重进/刷新/二次完成不得重置已评分卡。变式用新带权图 `S→T(5)、S→X(1)、X→T(1)`，先问「最少几条边」「最低总代价是多少」「这两个目标何时等价」；接受 1 条边、代价 2、等正代价条件。先作答并显示反馈，再用现有四级自评调用 `reviewCard`；答题不等于已评分，跳过不改变计划。以卡 ID 和原 `due` 作为轮次键，重复点击或回放不重复推进；刷新未评分轮可恢复答案与当前提示级别。用固定时钟覆盖日期边界。

### P3 — 关系卡片、复习收敛与旧入口迁移（`MOD-TEACHING-RELATION`）

1. 从课程定义而不是 Agent 共现推断构建关系：`fifo-queue → bfs-layer-order`（实现）；`bfs-layer-order → unweighted-shortest-path`（成立条件：按边数处理、相同正边权）；`state-graph → word-transformation`（迁移）。每条有稳定 ID、关系类型、简短解释、成立范围、存在时的反例引用和候选步骤。不把“队列导致最短”写成课程结论。
2. 在 `/knowledge/graph` 加独立「我的学习关系」卡片区域。保持 Agent 图谱原来源与用途，不将关系权重/掌握分写回。卡片从有效课程事件派生证据：有完成但无独立正确 → 已接触/有提示；有效独立迁移与边界首答 → 对应技能有独立证据；到期仍未回顾 → 提示待复习。一次练习不足以宣称完全掌握。证据引用丢失要显示「暂无可用记录」，不能编造。课程原始作答不进 Agent。
3. 首页合并原笔记的 `dueReviewEntries` 和教学卡的到期候选，仅在呈现层选下一步，不迁移或重复写旧日程。展示可追溯推荐理由，例如「上次把最少步数当成最低代价」；没有这种凭据时用真实原因「已到期」，不要臆断用户弱点。关系卡已有到期复习走统一课程复习路由，原笔记仍走原复习操作。
4. 核对学习记录保留 Dashboard 的任务板、笔记、进度等功能。仅移除已被新路径完整承接的重复 CTA；保留不同功能，使用原 storage key 及旧导出/导入不变。对疑似重复入口列出原、新实际落点和复测路径；不删除任何历史数据，也不靠静默重定向代替解释。

### P4 — 用时间片轮转验证抽象（`MOD-TEACHING-SCHEDULING`）

1. 增加课程 `round-robin`，从已完成 BFS 后的下一课/学习记录进入，不增加顶层导航；保留编码直达。复用课程页、进度、复习入口和步骤控件，不让 BFS 计算层知道调度类型。抽象只覆盖两课共用的显示/交互部分，不新建通用图形引擎。
2. 纯调度函数输入进程 `id, arrival, burst`、正整数时间片。初始限制 1–8 个进程，`arrival 0–100`、`burst 1–50`、`quantum 1–50`；重复 ID、非整数、越界和空集合须就地报错。FIFO，同一时刻按输入顺序处理到达，时间片末尾先入队新到达进程、再重排未完成的旧进程；队列空跳到下一到达时刻并保留空闲片段。切换成本记 0；切换次数只统计连续非空闲片段之间的不同进程，不把初次调度、跨空闲或同进程续片算成切换。
3. 验收夹具 `A(0,5), B(1,3), C(2,1)`：`q=2` 片段 `A[0,2), B[2,4), C[4,5), A[5,7), B[7,8), A[8,9)`，响应时间 `A=0,B=1,C=2`，切换 5；`q=4` 片段 `A[0,4), B[4,7), C[7,8), A[8,9)`，响应时间 `A=0,B=3,C=5`，切换 3。加到达空窗、单进程、同一时刻到达、时间片边界及短进程先完成的检查。响应时间定义为首次运行时刻减到达时刻，不是完成时间。不要用固定夹具的预置输出代替实际计算。
4. 用户先猜解释再运行，显示同一批次两条时间线和各进程首次响应；切换统计可独立查看并注明不计切换成本。时间线步进与就绪队列读同一真实快照，复用 reduced-motion 规则；复习改一项条件，用结构化作答与本地自评，不要求 AI 打分、不发 AC。

## 5. 写范围、迁移和回退

| 阶段 | 计划写范围（路径相对仓库） | 明确不动 |
|---|---|---|
| P0 | 本记录与受影响的前端/布局规格；仅在结构移动且缺覆盖时补相应特征测试 | 生产实现、API、运行时数据 |
| P1 | `frontend/src/components/Layout/` 的 Shell/两端导航与相关测试；拟新增两个页面、两项教学服务、入门实验组件与测试；文档。只在旧会话摘要确有需要时扩展 `guidedSession.ts` | 旧草稿键、原 `/workspace` 提交契约、Cookie、备份同步 |
| P2 | 教学页面、课程目录、BFS 领域计算、步进控件、教学存储与对应测试、文档 | Agent 掌握度、现有视频服务、Pyodide 执行合同 |
| P3 | 关系视图、知识图谱页、首页和学习记录推荐呈现与对应测试、文档 | 原复习及图谱数据的写法、导出格式、旧进度删除 |
| P4 | 新调度课程/实验、必要的共用课程显示层与对应测试、文档 | Java/Python 服务、桌面分发、第三方资源、现有调度算法变更 |

**迁移顺序**：原 URL 与浏览器数据试验夹具 → 新路由接住原手动引导 → 用真实浏览器确认旧引导与编码草稿还能继续 → 发布 P1/P2 → P3 才调整重复 CTA。不得删除浏览器 keys 或重置数据以通过测试。现有 `/home` 是入口，不是真实课程深链接；旧书签抵达新首页后可以继续原引导，不必做双主页。

**回退**：撤销当阶段路由及新视图即可重新使用旧版；原引导、草稿、原笔记和 Agent 记录没被迁走。旧版忽略新教学 key，新版重新上线仍用版本校验读取；不提供会抹掉新数据的降级脚本。若阶段必须更改 Bridge/API/备份格式，暂停这条基准执行线，先补 T3 契约、兼容/回退策略和生产者/消费者测试；不得在“重构”名义下隐式同步更多数据。

## 6. 验收、回归与交付证据

以下均为拟运行检查，状态全部 `unverified`。新增测试文件名可匹配仓库布局调整，但必须在改动前后维护具体 trace，测试可见行为而不是源码字符串或 mock 回显。

| ID / 需求 | 实施落点 | 必须覆盖的验收 | 计划证据 |
|---|---|---|---|
| AC-01 / REQ-TEACHING-1 | P1 Shell、首页、选择器 | `auth/status` 未决、失败、恢复三种情况；主按钮无需模型可操作，状态切换不丢正在填写的预测。用轻量网络拦截让 `/api/**` 不可用，仍能完成最小课。 | `AppShell.test.tsx`、拟新增 `LearningHomePage.test.tsx`；浏览器离线可用性走查 |
| AC-02 / REQ-TEACHING-1,4 | P1 路由和续学 | FOCUS 高于到期，课程续做高于旧引导，高于有效旧题草稿，高于复习；安静恢复不重选题；原引导消息、语言和草稿仍在；桌面/移动、刷新/后退、空账户、坏 ID。 | `teachingHome.test.ts`（拟新增）、`GuidedLearningPage.test.tsx`、`guidedSession.test.ts`、`Sidebar.test.tsx`、`useAppStore.test.ts`；浏览器双视口 |
| AC-03 / REQ-TEACHING-2,4 | P1/P2 存储 | 无数据、坏 JSON、未知版本、工作区隔离、存储失败重试、旧课版本映射、检测前一标签页已提交；首次/最后证据可区分，不覆盖旧数据。 | `teachingSession.test.ts`（拟新增）、页面刷新与双标签浏览器走查 |
| AC-04 / REQ-TEACHING-3 | P1/P2 视觉与步进 | 提交前无答案；图、队列和解释同一步，前后边界、改输入、暂停、切页和 reduce motion 行为正确。亮暗主题、键盘、320px 宽，图片与动画均可识别。 | `TeachingLessonPage.test.tsx`、`StepControls.test.tsx`（拟新增）；浏览器视觉与键盘证据 |
| AC-05 / REQ-TEACHING-2 | P2 课程计算 | 3×3 默认与不可达；两条等长合法单词路径都接受，无效变换拒绝；带权反例按步数与代价分别判断。错误后的重试不改写独立首答。 | `bfsLesson.test.ts`（拟新增），课程端到端流程 |
| AC-06 / REQ-TEACHING-4 | P1–P4 FOCUS 与反馈 | 桌面停靠/脱离聊天、移动聊天页签、分离按钮、流式、引导评估均静默；仍可在 Workspace 编辑和按原行为运行；课程不发起模型/判题，样例/平台判题标签仍分开。 | `AppShellFocusCheckpoint.test.tsx`、`AppShell.test.tsx`、`ChatPanel.test.tsx`、`GuidedLearningPage.test.tsx`、`GuidedLeetCodePanel.test.tsx`、`EditorPanel.test.tsx`；真实切换走查 |
| AC-07 / REQ-TEACHING-5 | P2/P3 到期与关系 | 未到期、恰到期、重复评分、刷新未评分、跳过、证据缺失、原笔记暂停与合法备份继续可用；无提示变式前不展示答案。 | `teachingSession.test.ts`、`reviewQueue.test.ts`、`workspaceImport.test.ts`、`workspaceExport.test.ts`、`KnowledgeGraphPage.test.ts` 和关系卡组件测试 |
| AC-08 / REQ-TEACHING-6 | P4 调度实验 | 两个时间片的步骤与指标符合夹具；覆盖空闲、并发到达、无效输入、刷新与键盘操作；不出现 AC/WA，也不依赖模型。 | `roundRobin.test.ts`（拟新增）、复用课程页面集成测试；浏览器对比两条轨迹 |

**执行方式**：每个阶段收敛后执行覆盖该阶段的 `npx vitest run <相关路径...>`、`npx tsc --noEmit`、`npm run lint`（在 `frontend/`）；不触碰的栈不运行。文档从仓库根执行 `python3 scripts/check-docs-links.py <本记录及被更新的规格>`。新文件作为 authority 前按工程协议执行 `git check-ignore -v <路径>`，`!docs/**` 是允许规则而不是已跟踪。UI 必须在真实浏览器上验证；记录可用静态资源条件、断网方式、视口、关键路由、操作和结果，组件测试不能替代视觉检查。计划中的检查不是现成果；按工程协议处理阶段级的回归门槛，不为这份文档先启动或安装服务。

**证据与报告**：阶段交付时在任务记录填 checker 与版本、精确命令、工作目录、UTC 起止、退出码、环境、结果、作用实体、输入文件 SHA-256 与聚合、日志/图片路径和指纹；只依据实际观察更新 verification。输入变了，旧证据记 stale，不能覆盖旧失败或借用历史成功。最终报告分开写「本地跑过」「CI 约束」「未验证」，列出未执行门禁及阻塞原因。设计状态未经人审不得写 `approved`。

**阶段退出条件**：新增模块由已交付的真实页面调用；无临时入口和伪成功；按范围回归旧用户数据和 FOCUS；trace 中没有把未执行检查标为通过。P1+P2 之前不切断旧引导路径；P4 必须证明复用的是同一个学习流程，而不只是长得一样的页面。


## 7. 实施记录（2026-12-03）

### 7.1 阶段状态与写范围

| 阶段 | 状态 | 实际写范围 |
|---|---|---|
| P0 | 已完成（夹具随测试落地） | 本记录；`frontend/src/**/*.test.ts(x)` 中的空工作区、旧引导+草稿、FOCUS+到期、非默认工作区、网关未决/失败/就绪、坏记录/未来版本夹具 |
| P1 | 已完成 | `AppShell.tsx`（非阻塞网关状态、路由）、`Sidebar.tsx`、`MobileTabBar.tsx`、`LearningHomePage.tsx`、`TeachingLessonPage.tsx`、`services/teachingHome.ts`、`services/teachingSession.ts`、`features/teaching/*`、`GuidedLearningPage` 路由迁移（页面本身未复制）、`guidedSession.peekGuidedSession` |
| P2 | 已完成 | `features/teaching/bfsLesson.ts`、`StepControls.tsx`、`Figures.tsx`、`TeachingReviewView.tsx`、课程定义与存储字段、`TeachingLessonPage` |
| P3 | 已完成 | 同目录 `relations.ts`、`KnowledgeGraphPage.tsx`「我的学习关系」、首页到期合并与推荐理由、`LearningSpacePage` 指定 `problemId` 的到期条目定位；未删除任何原笔记/任务板/导出数据 |
| P4 | 已完成 | `features/teaching/roundRobin.ts`、`round-robin` 课程、复用课程页/步进/时间线/复习；未改 Java/Python 服务、桌面分发或现有调度算法 |

未改动：`.env*`、`data/**`、构建产物、依赖目录、CI 配置、Java/Python 服务、Cookie/Provider、旧版 `algocoach-workspace-v1` 导入导出范围。教学记录使用独立键 `workspaceStorageKey('algocoach.teaching')`，没有加入旧导出、跨设备同步或 Agent 记忆。

### 7.2 需求到检查的 trace

| AC | 落地检查 |
|---|---|
| AC-01 | `AppShell.test.tsx`（未决/失败/恢复；未决时路由仍挂载）、`LearningHomePage.test.tsx`（无模型即可开始）、离线浏览器走查（`/home` → 课程 → 预测） |
| AC-02 | `teachingHome.test.ts`（FOCUS > 课程 > 引导 > 草稿 > 复习）、`LearningHomePage.test.tsx`（FOCUS 快捷入口禁用、课程恢复、引导恢复、到期路由）、`guidedSession.test.ts`、`Sidebar.test.tsx`、`useAppStore.test.ts` |
| AC-03 | `teachingSession.test.ts`（空键、坏 JSON、未来版本、revision 冲突、写失败保留旧值、工作区隔离、首答/最后一答、未知课程条目保留）、`TeachingLessonPage.test.tsx`（不可读记录临时试用不覆盖） |
| AC-04 | `TeachingLessonPage.test.tsx`（提交前无答案、提交后同一步揭晓、首答/最后一答）、`StepControls.test.tsx`（键盘、边界、播放、reduce motion）、WebKit 320px 走查无横向溢出 |
| AC-05 | `bfsLesson.test.ts`（默认/不可达、两条最短单词路线、合法偏长、非法相邻、带权反例）、`TeachingLessonPage.test.tsx`（错误后重试不改写首答） |
| AC-06 | `AppShellFocusCheckpoint.test.tsx`、`AppShell.test.tsx`、现有 `ChatPanel`/`GuidedLearningPage`/`GuidedLeetCodePanel`/`EditorPanel` 测试；课程页不引用 Agent、Monaco、Pyodide 或 Remotion |
| AC-07 | `teachingSession.test.ts`（到期边界、重复评分、未评分轮恢复、跳过不改计划）、`relations.test.ts`（独立/有提示/已接触/待复习、旧版本不作证明）、`reviewQueue.test.ts`、`workspaceImport.test.ts`、`workspaceExport.test.ts`、`KnowledgeGraphPage.teaching.test.tsx` |
| AC-08 | `roundRobin.test.ts`（q=2/q=4 夹具、空闲、同时到达、短进程、非法输入）、`TeachingLessonPage.test.tsx`（同批次两条时间线、切换统计、无 AC/WA、记录观察） |

### 7.3 本地运行记录

| 命令 | 工作目录 | UTC 起止 | 退出码 | 结果 | 输入指纹 |
|---|---|---|---|---|---|
| `npx tsc --noEmit` | `frontend/` | 2026-12-03T03:48:55Z–03:48:57Z | 0 | 通过，无输出 | 见 §7.4 |
| `npm run lint`（`eslint src --ext ts,tsx`） | `frontend/` | 2026-12-03T03:48:57Z–03:48:58Z | 0 | 通过，无告警 | 见 §7.4 |
| `npm test`（Vitest） | `frontend/` | 2026-12-03T03:48:58Z–03:49:01Z | 0 | 60 个测试文件、394 个测试全部通过 | 见 §7.4 |
| `python3 scripts/check-docs-links.py docs/frontend.md docs/deeptutor-adaptation.md frontend/src/components/Layout/README.md docs/intent/tasks/2026-12-03-teaching-workbench-plan.md` | 仓库根 | 2026-12-03T03:49:05Z–03:49:05Z | 0 | 22 个链接、1 个 id 引用通过 | 见 §7.4 |

环境：macOS arm64、Node/Vitest 1.6.1、jsdom、React 18。未启动 Gateway/Agent；测试不访问真实账号、模型 Provider 或生产题库。`frontend/src/features/teaching/**`、两个新页面、两个新服务及其测试都是新增文件；未新增依赖。

### 7.4 输入指纹与未验证项

- 变更输入指纹：33 个源码/测试/文档文件的 SHA-256 聚合为 `d2d678eba0ca909c69889cd543a2977c4f8cf536861e241e0298f7e0eec43866`（按 `git status --porcelain` 的已改/未跟踪文件排序后逐个 `shasum -a 256` 再聚合；本记录自身不计入）。
- 若上述输入之后变化，本轮结果保留但证据应记 `stale`；重新运行会生成新指纹。

**浏览器走查（本地跑过）**：omp headless WebKit，Vite `http://localhost:5175`，`/api` 无 Gateway（界面显示「无法连接 Java 网关」，本地课程仍可用）。

- `/home` 初始检查中状态条与课程入口同时可用；网关失败后仍停留在首页。
- 点击「开始」进入 `/learning/lesson/bfs-foundations`；提交前正文不含「队列先处理浅层」「距离恰好为 2」；选择 `(1,3)`、`(3,1)` 提交后出现正确答案、分层图与首答记录。
- 点击「下一步」进入 `maze-trace`；步进到第 2/9 步时当前节点、队列与层数同步更新；320×800 视口下 `document.documentElement.scrollWidth = 320`、无横向溢出；亮色与深色主题下迷宫、文字和底部导航可读。
- `/learning/lesson/round-robin` 提交预测（A、5）后进入运行对比，点击「运行两种时间片」出现 q=2/q=4 两条时间线、首次响应表与「时间片 2 → 5；时间片 4 → 3」，正文不含 AC/WA；320×800 下仍为 `scrollWidth = 320`。
- 未执行：CI 门禁（本仓库未为本变更运行 CI）、真实 Gateway/Agent 联合调试、非 WebKit 浏览器视觉矩阵、双标签页真实并发写、跨设备/备份边界（按设计不在本变更范围）。这些不写成通过。

### 7.5 旧入口、结构移动与数据核对

| 入口 | 原落点 | 新落点 | 复测路径 |
|---|---|---|---|
| 侧栏/移动「学习」 | `/home` → `GuidedLearningPage` | `/home` → `LearningHomePage`；旧引导改为 `/learning/guided` | 首页看到本地建议；有旧会话时显示「继续引导式学习」；`GuidedLearningPage.test.tsx` 仍通过 |
| 旧引导会话 | `algocoach.guidedLearning` | 同一键、同一迁移函数 | `guidedSession.test.ts`；首页只用 `peekGuidedSession` 读取，不迁移 |
| 学习记录 | `/learning/dashboard` | 保留原页面与数据，新增页头「继续内置课程」 | `LearningSpacePage.teaching.test.tsx`；原 `LearningSpacePage.test.tsx` 通过 |
| 原复盘笔记 | 学习记录/进度页自评 | 不变；首页只带 `openReviewId` 进入学习记录，仍由原页判定到期 | `LearningSpacePage` 指定条目不自动打开其它题；`reviewQueue.test.ts` 通过 |
| 知识图谱 | Agent 共现/掌握图 | 原图不变，新增「我的学习关系」只读课程证据 | `KnowledgeGraphPage.teaching.test.tsx`；`KnowledgeGraphPage.test.ts` 通过 |
| 编码工作区 | `/workspace` | 不变；首页用 `location.state.openPanel` 恢复，不调用 `setActiveProblem` | `AppShell.test.tsx`、`useAppStore.test.ts` |
| 教学复习 | 无 | `/learning/lesson/:lessonId?review=<cardId>` | `TeachingLessonPage.test.tsx` 的到期、评分与重复评分用例 |

结构移动（旧引导路由、新首页/课程路由）与行为变更（网关非阻塞、首页选择器）分别由上述路由测试和 `AppShell.test.tsx` / `teachingHome.test.ts` 覆盖。没有删除 localStorage 键、重置数据或静默重定向历史入口；`.env*`、`data/**`、备份导入导出、Agent 记忆和 CI 配置未改。

## 8. 质量审查修复

Type: bugfix · Tier: T3（浏览器本地持久化隔离和复习写契约） · Design: draft。基线为 `cc863bd` 和 §7 的历史结果；下列触发条件来自源码审查。保留 v1 信封和现有记录，不扩展 Agent、备份或同步，不改 CI 配置；无新依赖，不提交。写范围：教学服务、课程目录与图表、教学页及其调用者/测试、两条 desktop UI 检查和用户入口文档。

| 优先级 / 验收 | 触发与预期 |
|---|---|
| P1 / AC-01、02 | 打包脚本从新首页进入学习记录、编码；独立 UI 检查分别识别 `/home`、`/learning/guided`。 |
| P1 / AC-03 | 甲、乙同 revision；乙切换后甲的旧页写不得落到乙，也不得绕过冲突恢复。 |
| P1 / AC-07 | 未提交答案不得评分；同轮两个页面不能互相覆盖作答；保留旧页直至下一轮到期，仍不得提交或评分到下一轮。已评分仍幂等，不清空备份和历史数据。 |
| P1 / AC-08 | `A(0,4), B(0,1), C(1,1), q=2` 首三段 A、B、C；原 q=2/q=4 夹具不变。已有等待者 → 新到达者 → 未完的当前进程。 |
| P2 / AC-03、05 | `round: null` 或 `lastRating: null` 降级、保留原值；v1 已完成入门从首页/学习记录续到 `maze-trace`；提示使用跨刷新保留，明示答案的提示记 `revealed`；迁移题不预显最短路线。 |
| P2 / AC-04、08 | 迷宫及答案/实验输入改变后移除旧反馈，保留历史作答；轮转用共用控件从同一快照呈现时间线与就绪队列，减少动态效果仍可步进；完成后重开停在 `rr-recap`。 |
| P2 / AC-07 | 正确边数/代价但误选等价条件，推荐理由为「已到期」；未完成但使用提示不标为完成。 |
| P3 / AC-03 | 试用走完整课不创建卡、不承诺日后到期。 |

验证：覆盖教学与调用方的回归、前端静态检查、文档链接、真实浏览器双标签和步进、桌面检查；分别记录当前源码和打包产物验证，区分 CI 未执行。风险边界：localStorage 不提供跨进程原子 CAS；旧记录在首次成功写入前不改写；无独立设计审批。

### 8.1 最终本地验收

环境：Darwin arm64，Node 26.13.1、npm 11.20.0、Vitest 1.6.1、Vite 5、Electron 39.8.10、electron-builder 26.18.0。基线 `cc863bd` 加本轮未提交更改。`QA` 为本机临时目录 `$TMPDIR/algocoach-teaching-qa.kthhMbkq`；33 个输入的 `input-manifest.sha256` 聚合 SHA-256 为 `e89c5134a778e3290df58bdf35b1a3c6f81da5804d74a9ba7f543ca3dc0c7d3f`。清单含修改源码、测试及构建配置，不含本证据文档。

EVIDENCE-230 前端回归与静态门禁（AC-01–08）

| CWD | 执行命令 | UTC 起止 | 退出 / 结果 |
|---|---|---|---|
| `frontend/` | `npx vitest run src/features/teaching src/services/teachingSession.test.ts src/services/teachingHome.test.ts src/services/guidedSession.test.ts src/services/reviewQueue.test.ts src/pages/TeachingLessonPage.test.tsx src/pages/LearningHomePage.test.tsx src/pages/LearningSpacePage src/pages/KnowledgeGraphPage src/components/Layout/AppShell.test.tsx src/components/Layout/AppShellFocusCheckpoint.test.tsx src/components/Layout/Sidebar.test.tsx` | 2026-12-03 08:13:50–08:13:52 | 0；18 文件、135 测试通过。覆盖等 revision 切空间、旧轮次提交/评分、无答案拒绝评分、原值保留、v1 续学、提示恢复、轮转 FIFO 和步进。 |
| `frontend/` | `npx tsc --noEmit`；`npm run lint` | 08:13:50–08:13:53；08:13:53–08:13:54 | 0、0 |
| `desktop/` | `node --check scripts/verify-packaged-python.mjs && node --check scripts/verify-ui.mjs` | 08:12:34–08:12:34 | 0；脚本从此检查后未变。 |
| 仓库根 | `python3 scripts/check-docs-links.py README.md docs/frontend.md docs/intent/tasks/2026-12-03-teaching-workbench-plan.md` | 08:12:34–08:12:34 | 0；证据段落追加前的 30 链接、1 ID；追加后的复跑输出见 `QA/docs-links.log`。 |

初次前端检查记录：08:12:34–08:12:38，两条新测试断言错误（不可达轨迹仍含初始与出队两帧；减少动态效果的说明含「播放」）及复习失败分支的 TS 类型收窄错误；修正后上述复跑通过。Vitest 仍有 Node 实验性 Storage / React Router future flag 提示。

EVIDENCE-231 真实 Chromium（AC-01、03–05、08）

- 从仓库根以 `startDesktopServer({port:5217, distRoot: QA + '/desktop/embedded-dist', gatewayBaseUrl:'http://127.0.0.1:1'})` 启动静态产物；omp browser 启动独立 Chrome，320 × 800，仅访问 loopback。08:14:53.760–08:15:00.197：从新首页进入 BFS；第二标签页通过设置创建并切换 Workspace；两个空间 `revision` 均为 1 时第一标签页提交得到冲突提示，两份原始记录不变。
- 08:15:32.218–08:15:32.577：开启系统减少动态效果，时间片 2 播放器无自动播放；键盘步进显示 FIFO `A → B → C` 和对应就绪队列，`scrollWidth=320`。截图 `omp-sshots-15e60b99d406225b.webp`，SHA-256 `58aac0cbefe39500bdc1fa5ff1a1a69091779d2f588e5c4ef4e0d97546191a18`。
- 08:16:05.583–08:16:06.376：迷宫输入变为不可达后移除旧反馈、保留历史观察；迁移题输入提示不露最短路线；打开边界题提示、刷新后正确作答，首答保留 `revealed`。浏览器断言无错误。

EVIDENCE-232 新 macOS arm64 打包产物（AC-01、02、06）

- `frontend/`：`./node_modules/.bin/vite build --emptyOutDir --outDir "$QA/desktop/embedded-dist"`，08:13:50–08:13:55，退出 0，Vite 报告大型 chunk 提示。`frontend-build.log` SHA-256 `cc68253295b7c0db3bd54a2c6be5d6dbb26ca6d3f51b77556783e268f108f230`。
- `QA/desktop/`：`CSC_IDENTITY_AUTO_DISCOVERY=false "$repo/desktop/node_modules/.bin/electron-builder" --config sidecar-builder.cjs --mac --arm64 --dir --config.npmRebuild=false --publish never`，08:15:32–08:15:37，退出 0；复用本地 arm64 侧车输入，生成临时未签名 `.app`。`app.asar` SHA-256 `f38063eb83533b219726760fa55246907b3a53e3d75879abac3f1a239c6f6316`。首次尝试指定不存在的本地 Electron dist，退出 1；改用 builder 解析 Electron 后成功。
- `desktop/`（`ALGOCOACH_DESKTOP_BINARY` 指向上述临时 `.app`）：`npm run verify:packaged-python`，08:16:29–08:16:45，退出 0；新首页 → 学习记录 → 编码，FOCUS、失败与通过的 Python 样例、侧车退出正常。`packaged-python.log` SHA-256 `9b73cb7762d84e1146472f3162e6c9bf8e2b49d74ed18e3bc21f9eed3248e0f2`。
- 同目录、同产物：`npm run verify:ui`，08:16:45–08:17:12，退出 0；实际点击经过首页与原引导页、学习记录，8 路由和 390px 布局通过。`desktop-ui.log` SHA-256 `23534f48549b4cc4f05511125e11dca0a334405a51f5309b2f1599ebd02709a6`；截图目录 `$TMPDIR/algocoach-ui-screens-MT3oB7`。

未执行：GitHub Actions、Linux AppImage、签名/公证、全仓测试与 mutation 测试。没有使用用户浏览器资料或真实平台账号；不宣称浏览器存储具有跨进程原子 CAS。
