# dsh-roblox-studio

DeepSeek Harness 原生插件：为 `mcp-roblox-studio`（`@deepseek-ai/dsh-mcp-client` 桥接的 Roblox Studio MCP）补充一个人机界面。

已适配当前 DSH 0.2.2 系列（`@deepseek-ai/cordis` 4.1、`@deepseek-ai/schemastery` 3.19）；配置改为 `.volatile()` 声明式表单后，激活实例、修改超时、保存同步目录都会**即时生效**，不再重启插件。

## 功能

- **Settings → Roblox Studio** 设置分区：
  - 实时列出当前通过 Roblox Studio MCP 连接的 Studio 实例（`list_roblox_studios`，独立 MCP stdio 连接，不影响 Agent 的工具连接）
  - 一键**激活**某个实例、取消激活
  - 显示 MCP 桥状态、实例掉线（stale）标记
- 激活选择通过 `ctx.systemPrompt.context` 注入 Agent 运行时上下文：Agent 会被明确告知在所有 `mcp__roblox__*` 工具调用中使用该 `studio_id`，其他已连接实例不会被误操作；选择失效时会收到告警。
- 选择持久化在 profile 的 `roblox-studio` 条目配置里（DSH Settings 表单服务维护 revision，冲突写入会被拒绝）。

> **关于脚本同步**：磁盘 ↔ Studio 的实时双向脚本同步请使用 Roblox Studio **官方 Script Sync**（资源管理器中右键服务或文件夹 → “Sync to…” 选择本地目录，重开工程自动恢复）。它没有 MCP 编程接口，无法由插件代为启动，因此本插件不重复实现单向快照式同步，而是围绕它做增值：

- **官方同步状态面板**：设置页通过 `InstanceFileSyncService`（MCP `execute_luau` 可达）实时显示激活实例上处于官方同步的服务/文件夹（同步根）、出错树与查询失败原因，45s 缓存 + 定时/事件刷新。
- **Agent 文件优先引导**：设置「本地同步目录」后，当激活实例存在同步根时，运行时上下文会告知 Agent——同步范围内的脚本优先直接编辑本地 Rojo 风格文件（`*.server/.client/.local/.legacy.luau`、`文件夹/init.*.luau`），磁盘变更由官方同步实时回写 Studio，比走 MCP 写入更快也更不易冲突。

## 安装

要求：DSH 0.2.2 及以上（Desktop 使用 `desktop` profile），Roblox Studio 已安装并启用官方 MCP 插件。

**推荐**：打开 GUI → **Plugins** → **Add plugin** → 选择本目录。

或者用 CLI 安装到当前 profile：

```sh
git clone https://gitee.com/nidiehhh/dsh-roblox-studio.git
dsh plugin --profile desktop add /path/to/dsh-roblox-studio
```

安装后重启 DSH（或重新加载页面），打开 GUI → 设置 → **Roblox Studio**。

## 深浅主题

界面全部走 DSH 设计系统 alias（`--dsw-alias-*`），跟随 `body[data-ds-dark-theme]` 自动切换深/浅色。

## 配置（profile 条目 `roblox-studio`）

所有字段都是 `.volatile()`（DSH 的可热更新配置），保存在当前 profile 的 patch 层，可用设置页或 profile patch 修改：

| 字段 | 默认 | 说明 |
|---|---|---|
| `serverName` | `roblox` | 对应 mcp-client 条目的 serverName，用于工具名提示 |
| `launcherCommand` | 自动探测 | StudioMCP 启动命令；空 = `~/.dsh/roblox-studio-mcp.cmd` → 最新 `StudioMCP.exe` |
| `activeStudioId` / `activeStudioLabel` | 空 | 由设置界面维护 |
| `refreshTimeoutMs` | 20000 | 每次 MCP 请求超时 |
| `scriptSyncRoot` | 空 | 官方 Script Sync 的本地目录；设置后 Agent 会优先直接编辑同步范围内的本地文件 |

在 profile 的 `cordis.patch.yml` 里覆盖默认值：

```yaml
- id: roblox-studio
  config:
    refreshTimeoutMs: 30000
```

从旧版本升级时，DSH 会在启动后把 `~/.dsh/settings.yaml` 里的 `roblox-studio:` 段一次性导入本条目，原文件改名为 `settings.yaml.imported`。

## 路线

- `/_dsh/roblox-studio/settings`：GET 快照（含 `scriptSync` 官方同步状态视图）；POST `{action:'refresh'}` / `{action:'activate', studioId, expectedRevision}` / `{action:'clear', expectedRevision}` / `{action:'saveScriptSyncRoot', scriptSyncRoot, expectedRevision}`（同源校验）。

## 开发与测试

插件无需本地安装依赖：`@deepseek-ai/*` 由 DSH 安装目录提供。测试用 DSH 自带的 Node 运行：

```sh
node tests/mock-chain.mjs   # 设置路由 + 运行时上下文的契约测试（不启动 Studio）
node tests/bridge-smoke.mjs # 真实 StudioMCP 连接冒烟测试（需要 Roblox Studio 已打开）
```
