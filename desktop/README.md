# 算法练习室桌面端

桌面壳采用 Electron，发布优先级为 macOS Apple Silicon（arm64）→ macOS Intel（x64）→ Linux x86_64。它复用 `frontend/` 的 React 工作区，启动时加载学习空间和编码练习；`/api`、`/animations` 通过本地服务转发到 Java Gateway。

## 开发

```bash
cd frontend && npm install && npm run build
cd ../desktop && npm ci && npm run dev
```

开发模式会自动启动 Vite（默认 `5177`）。如果 Gateway 未启动，桌面端仍能进入本地练习本；设置 `ALGOCOACH_GATEWAY_URL` 可改写 API 地址。

如果希望桌面端管理本地后端进程，可以设置 `ALGOCOACH_AUTOSTART_SERVICES=1`。它会在检测到 `backend/gateway/target/*.jar` 和 Agent 目录后启动自己拥有的 Gateway / Agent 子进程，退出应用时只回收自己启动的进程；数据库、知识库和索引位于应用的用户数据目录，不写入安装目录。未检测到构建产物时不会阻止离线练习。打包应用需要从源码目录启动服务时，再设置 `ALGOCOACH_SERVICE_ROOT=/path/to/AlgoCoach`。

## 打包

```bash
cd frontend && npm run build
cd ../backend/gateway && mvn -B -DskipTests package
cd ../../desktop && npm ci
npm run prepare:sidecar
npm run package:mac:arm64  # Apple Silicon（M 系列）
npm run package:linux      # Linux x86_64
```

在 Apple Silicon Mac 上使用原生 arm64 的 Java、Python 和 Node 构建。Gateway 会打包 Netty 的 `osx-aarch_64` 原生 DNS 解析器，读取 macOS 的 DNS 配置，而不是回退到通用 DNS 发现。`package:mac` 仍默认构建 arm64；Intel Mac 使用 `npm run package:mac:x64`，对应的 Gateway 构建使用 `osx-x86_64` 解析器。

Linux x86_64 产物包括 `AppImage` 和 `deb`，构建时会校验 Debian maintainer 元数据，并把前端静态资源嵌入安装包。

Apple Silicon 构建后运行 `npm run verify:mac:arm64` 和 `npm run verify:mac:sidecar`。后者会解压 ZIP，启动内置 Python 和 Java，并检查 Gateway JAR 只包含 arm64 版 macOS DNS 解析器。Linux 运行 `npm run verify:linux`，Intel Mac 运行 `npm run verify:mac:x64`。

没有配置 Apple Developer ID 和公证凭据时，构建产物不具备 Developer ID 签名或公证。macOS 可能拦截从网络下载的应用；本地启动验证不等于 Gatekeeper 验证。

本地开发可运行 `npm run verify:runtime`，它会检查 SPA fallback、本地 API 代理和异常资源路径处理。源码环境中安装 Java 和 Agent 依赖并构建 Gateway 后，可运行 `npm run verify:services`，以临时目录和端口验证 Gateway 到 Agent 的连接以及数据库位置；`npm run verify:conversation` 使用本地模拟模型验证桌面代理到流式对话的链路。

桌面管理的服务使用应用用户数据目录；以前手动启动服务时保存在仓库 `data/` 的数据不会自动迁移。

默认打包命令会把 Gateway、Agent、Python 和 Java 侧车一起放入安装包；如果只需要前端薄壳，可使用 `package:mac:thin` 或 `package:linux:thin`，安装后需要另行启动后端。

从 v0.2.2 起，完整桌面安装包默认不包含知识库和向量检索组件。在「知识库」点击「安装知识库组件」才会从 PyPI 下载经哈希校验的依赖；安装完成后退出并重新打开应用即可启用。未安装也可使用编码练习、教练对话和关键词记忆。安装不会迁移或删除既有源文件、索引或配置；本地 Embedding 模型首次用于索引时可能另行下载。源码部署和薄壳连接的后端不受此流程影响。

## 侧车运行环境实验

在目标平台的构建机上安装 uv、Python 3.12 和带 `jmods` 的 JDK 21（与 CI 一致，推荐 Temurin），并构建 Gateway 后，运行 `npm run prepare:sidecar`。脚本使用带哈希的 `agent-requirements.lock` 创建独立 Python 环境，再将依赖、Python 运行时、jlink Java 运行时和后端代码写入 `sidecar-stage/`；Python 运行时中的构建机符号链接会被解引用，并断言侧车不指向构建目录之外。构建时会检查运行时和目标架构；默认打包入口会拒绝缺失或架构不匹配的侧车。移动此目录后，通过 `ALGOCOACH_SERVICE_ROOT=/绝对路径/sidecar-stage npm run verify:services` 验证启动。

侧车只打包运行所需的压缩 Java 镜像，不附带完整 JDK。Python 保留一个 3.12 启动器及相对符号链接，不附带基础发行版的 pip、IDLE 或开发头文件；Agent 锁定依赖不变。macOS 安装包仅保留 Electron 的英文和简体、繁体中文界面资源。

准备侧车后，运行 `npm run package:linux:sidecar` 或 `npm run package:mac:sidecar` 打包。macOS arm64 可用 `npm run verify:mac:sidecar` 检查 ZIP 内的 Python、Java 和 Gateway JAR。

`npm run verify:packaged-python` 在临时用户配置下运行真实桌面窗口：打开学习记录和编码练习、进入专注、运行一个失败和一个通过的 Python 样例、退出并确认侧车关闭。Linux 默认测试解包目录，需要 `xvfb-run`；macOS 默认测试当前架构的解包 `.app`。要验证实际 DMG，从挂载的磁盘映像复制 `.app` 到临时目录，并设置 `ALGOCOACH_DESKTOP_BINARY` 为该副本中的 `Contents/MacOS/算法练习室`。检查不需要真实模型或题库账号。

`npm run verify:ui` 在同一临时配置下自动巡检全部页面和本地交互：侧栏路由、学习模式、专注练习、笔记保存与重开、Provider 密钥输入与切换、题库登录字段、主题切换，以及 390px 宽度的横向溢出。截图写入临时目录；有控制台错误会一并列出。
