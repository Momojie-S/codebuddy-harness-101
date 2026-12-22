# CodeBuddy / WorkBuddy Code 的插件与钩子机制（本机实测）

> 版本基准：WorkBuddy Code CN 5.1.0（`buddycn --cli`），harness `@tencent-ai/codebuddy-code` 2.190.0。2026-12-22 本机实测 + 读 `D:\code\softwares\CodeBuddy\resources\app\extensions\genie\harness\node_modules\@tencent-ai\agent-harness\cli\dist-server\*.cjs`。

## 1. 名称对照

| 地方 | 名字 |
|---|---|
| 安装包 / 注册表 / `product.json` `nameLong`、`win32NameVersion` | **WorkBuddy Code CN** |
| `product.json` `nameShort` / 安装目录 | CodeBuddy CN / `D:\code\softwares\CodeBuddy` |
| 可执行文件 | `CodeBuddy CN.exe` |
| 命令行入口 | `buddycn`（`bin\buddycn`） |
| 配置目录 | `~/.codebuddy` |
| 共享数据目录 | `~/.codebuddy-shared` |

## 2. 插件形态

- 插件 = 目录 + `.codebuddy-plugin/plugin.json` 清单（兼容识别 `.workbuddy-plugin/`、`.claude-plugin/`）
- 市场 = 目录 + `.codebuddy-plugin/marketplace.json`（`{name, description, owner?, plugins:[{name, source, version, description, ...}]}`，`source` 是相对市场根目录的路径）
- 本机插件市场清单在 `~/.codebuddy/plugins/known_marketplaces.json`；已装插件登记在 `~/.codebuddy/plugins/installed_plugins.json`；启用开关在 `~/.codebuddy/settings.json` 的 `enabledPlugins`（键 `插件名@市场名`）
- 插件装载器支持组件：agents / commands / skills / hooks / mcpServers / lspServers / outputStyles
- 插件里的占位符：`${CODEBUDDY_PLUGIN_ROOT}`（兼容 `${CLAUDE_PLUGIN_ROOT}`）、`${CODEBUDDY_PROJECT_DIR}`（兼容 `${CLAUDE_PROJECT_DIR}`）、`${CODEBUDDY_PLUGIN_DATA}` 会在钩子命令与 MCP 配置里替换

## 3. CLI 开发形态（本机实测）

```bash
buddycn --cli --plugin-dir "D:/code/workspace/codebuddy-harness-101/plugins" \
  -p "你的问题" --permission-mode dontAsk --model hy4flash-free
```

- `--plugin-dir` 接受的是**市场目录**（里面要有 `.codebuddy-plugin/marketplace.json`），传单个插件目录会被跳过并警告：`Skipping --plugin-dir '...': it is a single plugin; --plugin-dir takes a marketplace directory whose .codebuddy-plugin/marketplace.json lists the plugin.`
- 传市场目录后，宿主会：把市场登记进 `known_marketplaces.json`（`source: {source:"directory", path:...}`）、把插件装进 `~/.codebuddy/plugins/cache/<市场名>/<插件名>/<版本>/`、往 `settings.json` 的 `enabledPlugins` 写 `插件名@市场名: true`。**这些写入是持久的**；测试临时市场要手工清掉。
- 安装副本是拷贝，不跟踪源码：改了插件要 bump 版本再重跑才会刷新 cache。
- 钩子进程的 cwd 是用户主目录（`C:\Users\Administrator`），**不是**会话 workspace；workspace 路径从环境变量 `CODEBUDDY_PROJECT_DIR` / `CLAUDE_PROJECT_DIR` 取。
- stdin JSON 字段：`session_id, transcript_path, hook_event_name, source, agent_type, permission_mode, client, version, generation_id, model`（没有 cwd 字段）。
- 钩子 `timeout` 单位是**秒**（宿主 `timeout*1000` 转毫秒）。

## 4. 钩子 stdout 契约

```json
{ "suppressOutput": true,
  "hookSpecificOutput": { "hookEventName": "SessionStart", "additionalContext": "..." } }
```

- `additionalContext` 被 `collectHookContextOutput` 收进会话上下文
- `suppressOutput: true` 抑制额外消息输出；裸 stdout 在 `suppressOutput` 不为 true 时也会被收进上下文
- 钩子不输出内容时写 `{"suppressOutput":true}` 静默放行

## 5. 已知坑

- 用户级 `~/.codebuddy/settings.json` 里的 `hooks.SessionStart` 和插件自带 hooks 是两条独立通道，同装会各注入一次；用插件就撤用户级钩子（见 momojie-assistant `ops/home/codebuddy/全局指令.md`）。
- CLI 以 `--strict-mcp-config` 启动，workspace 的 `.mcp.json` 不会自动读，要显式 `--mcp-config .mcp.json`。
- 无窗口 `--cli` 跑完可能留下 `--cli-args-file` 进程；冒烟完用 PowerShell 按命令行过滤清理。

## 6. 按项目（workspace）启用插件

- 项目级 CodeBuddy 设置文件 = `<workspace>/.codebuddy/settings.json`，可写 `enabledPlugins`（`{ "插件名@市场名": true }`）。
- 实测（2026-12-22）：在 `codebuddy-harness-101/.codebuddy/settings.json` 写 `plugin-dev@codebuddy-plugins-official: true` 后，只有该 workspace 的会话加载 `plugin-dev`（日志 `Loaded plugin components for plugin-dev... 3 agent(s), 1 command(s), 7 skill(s)`）；在别的 workspace 跑的会话完全不加载它（日志零命中）。
- 前提：插件必须已在 `~/.codebuddy/plugins/installed_plugins.json` 有安装记录、缓存目录 `~/.codebuddy/plugins/cache/<市场名>/<插件名>/<版本>` 有文件。项目级 `enabledPlugins` 只负责“在这个 workspace 启用”，不做安装。
- 官方市场插件的安装：CLI 的 `--cli` 模式不跑 `plugin` 子命令（会提示 `--cli does not run the 'plugin' subcommand`）；本次是把官方市场目录里 `plugin-dev` 拷进缓存目录、往 `installed_plugins.json` 补一条 `scope: "user"` 的安装记录（不写 `settings.json` 的 `enabledPlugins`），再用项目级设置只在本仓启用。
- 注意：`plugin-dev` 的 `agents/*.md` frontmatter 在加载时打 `Malformed YAML frontmatter` 警告（3 个 agent），但组件仍计入加载统计；7 个 skill 和 `/plugin-dev:create-plugin` 命令正常加载。
