# AGENTS.md

本仓库是个人 CodeBuddy / WorkBuddy Code（腾讯官方 harness）插件合集 + 使用心得文档。指导在此仓库工作的 AI agent。全局指令见 `~/.codebuddy/CODEBUDDY.md`（源自 `~/.zcode/AGENTS.md`），本文件只管本仓。

## 1. 仓库结构

```
codebuddy-harness-101/
├── plugins/                 # 插件合集：本地开发用普通目录（发布时再拆独立仓）
│   ├── marketplace.json     # 本地开发市场目录（插件名 dev-codebuddy-harness-101）
│   ├── private/             # 私有插件（不发布，环境钉死本机）——只能是子模块，见 §2.1
│   └── third-party/         # 三方插件（他人源码，参考/收录）
├── docs/
│   ├── official-usage/      # CodeBuddy 官方功能使用说明（活文档）
│   └── research/            # 调研笔记（版本快照，不追更）
├── scripts/                 # 探查/冒烟脚本（headless 冒烟 runner 等）
├── forks/                   # 官方仓 fork（读源码用）
├── .env                     # workspace 级环境变量（gitignore；GH_TOKEN 等凭据）
├── .temp/                   # 临时文件（gitignore）
├── AGENTS.md                # 本文件（提交）
├── AGENTS.local.md          # 个人指令（gitignore，不提交）
└── README.md                # 访客入口：插件目录表 + 文章索引
```

## 2. 插件开发规范

### 2.1 插件形态

CodeBuddy 插件 = 一个目录 + `.codebuddy-plugin/plugin.json` 清单（兼容识别 `.workbuddy-plugin/`、`.claude-plugin/`，标准目录名是 `.codebuddy-plugin/`）。清单必填 `name`，可选组件字段：`skills` / `commands` / `agents` / `hooks`（指向 JSON 文件） / `mcpServers`（内联或文件） / `lspServers` / `outputStyles` / `settings` / `userConfig` 等。组件路径不得逃出插件根；钩子命令与 MCP 参数用 `${CODEBUDDY_PLUGIN_ROOT}`（兼容 `${CLAUDE_PLUGIN_ROOT}`）引用运行时插件目录，工作区路径用 `${CODEBUDDY_PROJECT_DIR}`（兼容 `${CLAUDE_PROJECT_DIR}`）。

命名：自研插件统一 `codebuddy-` 前缀（如 `codebuddy-agents-local`），插件名 = 目录名 = 清单 name。

**插件一律用 git submodule 挂载，不作为普通文件夹提交**（2026-12-23 人类老莫定）：源码放独立的 `Momojie-S/<插件名>` 仓，本仓 `plugins/<插件名>` 以子模块挂进来（私有插件放 `plugins/private/<插件名>`，源码放私有仓）——路径不变，本地市场清单的 `source` 照旧。新增插件流程：建 `Momojie-S/<插件名>` 仓 → `git submodule add <url> plugins/<插件名>` → 在 `marketplace.json` 登记。往本仓提交前先看 `git status` 里 `plugins/` 下有没有新出现的普通文件夹（非子模块），再对照 `git ls-files -s plugins | awk '$1=="160000"'` 里的子模块清单。

### 2.2 hooks（当前主力组件）

格式（官方插件实例核对过，`hooks/hooks.json`）：

```json
{ "hooks": { "SessionStart": [
  { "matcher": "*", "hooks": [
    { "type": "command", "command": "node \"${CODEBUDDY_PLUGIN_ROOT}/scripts/x.mjs\"", "timeout": 10 }
  ]}
]}}
```

- 事件（bundle 枚举）：SessionStart / SessionEnd / UserPromptSubmit / PreToolUse / PostToolUse / PostToolUseFailure / Stop / SubagentStop / SubagentStart / PreCompact / PostCompact / Notification / ConfigChange / InstructionsLoaded / PermissionRequest / PermissionDenied / Elicitation / ElicitationResult / TaskCreated / TaskCompleted / TeammateIdle / CwdChanged / FileChanged / FinalStop / UserPromptExpansion / Setup / StopFailure / WorktreeCreate / WorktreeRemove
- 钩子条目字段：`type`（command | prompt | agent | http）、`command`、`timeout`（**秒**，宿主乘 1000 转毫秒）、`shell`、`asyncRewake`；`matcher` 是字符串（`*` 匹配全部）
- 钩子进程由宿主 spawn，**cwd 是用户主目录（`C:\Users\Administrator`）而不是 workspace**；工作区路径从环境变量 `CODEBUDDY_PROJECT_DIR`（或 `CLAUDE_PROJECT_DIR`）取
- stdin 是 JSON：`session_id, transcript_path, hook_event_name, source, agent_type, permission_mode, client, version, generation_id, model`（没有 cwd 字段）
- stdout 契约：`{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"..."}}` 注入上下文；`{"suppressOutput":true}` 抑制额外消息输出；裸 stdout 在 `suppressOutput` 不为 true 时也会被 `collectHookContextOutput` 收进上下文
- 插件携带的 hooks 自动启用；配置文件 `~/.codebuddy/settings.json` 里的 `hooks` 才需要显式配置

### 2.3 开发与验证流程

1. 在 `plugins/<name>/` 写源码与清单；插件内文档分层：README 面向使用者，原理/取舍放插件目录 `docs/design/`（README 不写原理，文末链接指向 design 文档）
2. `plugins/marketplace.json` 是本地开发市场：条目用相对 `source` 路径，市场名 `dev-` 前缀；市场清单正本在 `plugins/.codebuddy-plugin/marketplace.json`（`--plugin-dir` 认这个路径）；根 `plugins/marketplace.json` 保留副本以对齐 zcode-harness-101 习惯
3. 安装/更新：CLI 开发形态 `buddycn --cli --plugin-dir <本仓 plugins 目录> ...`（会把市场注册进 `~/.codebuddy/plugins/known_marketplaces.json` 并装进缓存 `~/.codebuddy/plugins/cache/<市场名>/<插件>/<版本>`，同时写 `settings.json` 的 `enabledPlugins`）；桌面版走后装插件市场添加本仓 `plugins` 目录。**已开的会话不热加载插件钩子，装/改后要新会话才生效**
4. 改代码后 **bump 版本 + 市场刷新重装**才生效——cache 安装副本不跟踪源码，没有热加载
5. 冒烟：`buddycn --cli --plugin-dir <plugins 目录> -p "<问话>" --permission-mode dontAsk --model hy4flash-free`（免费模型，别烧额度）；看钩子是否触发的证据：钩子里写日志或用 `--debug`
6. 排障：CodeBuddy 日志在 `~/.codebuddy/logs/`；插件市场与钩子的 bundle 在 `D:\code\softwares\CodeBuddy\resources\app\extensions\genie\harness\node_modules\@tencent-ai\agent-harness\cli\dist-server\*.cjs`（grep 关键词定位）

### 2.4 发布

暂不发布。将来发布：插件拆独立 GitHub 仓（市场指仓）或市场直接指本仓目录；转公开前敏感扫描（扫历史 `.env`/密钥类文件名 + `gho_|sk-` token 模式，`.gitignore` 排除 `.env` 是第一道防线）。

## 3. 本机 CodeBuddy 机制备忘（插件开发的背景知识）

- **名称**：安装包/注册表 **WorkBuddy Code CN**；短名 CodeBuddy CN；exe `CodeBuddy CN.exe`；命令行 `buddycn`；配置目录 `~/.codebuddy`
- **CLI 形态**：`buddycn --cli -- [options] [prompt] [directory]`；`-p` 打印退出、`--output-format text|json|stream-json`、`--model`、`--permission-mode`、`--mcp-config <file>`（CLI 以 strict MCP 模式启动，不读 user/project/local scope，要显式传）、`--plugin-dir <dir>`（插件市场目录）
- **CLI 的 `--plugin-dir` 接受的是市场目录**（含 `.codebuddy-plugin/marketplace.json` 的目录），单个插件目录会被跳过并警告；会把市场登记进 `known_marketplaces.json`、把插件装进 cache、往 `settings.json` 的 `enabledPlugins` 写 `插件名@市场名: true`
- **workspace 级 MCP**：IDE 读工作区根 `.mcp.json`（`mcpServers`）但有项目级审批门（`state.vscdb` globalState blob 里的 `mcp.projectApproval.<hash>`）；CLI 要显式 `--mcp-config .mcp.json`
- **指令文件**：用户级 `~/.codebuddy/CODEBUDDY.md`；workspace 的 `AGENTS.md` / `CODEBUDDY.md` / `CODEBUDDY.local.md` 原生加载；`AGENTS.local.md` 原生不加载（本仓首个插件补这个缺口）
- **模型**：人类老莫定 CodeBuddy 用来蹭免费额度，子 agent 一律免费模型 `hy4flash-free`
- CodeBuddy 安装：桌面版 `D:\code\softwares\CodeBuddy`（`CodeBuddy CN.exe`），命令行 `D:\code\softwares\CodeBuddy\bin\buddycn`，捆绑 harness 在 `resources\app\extensions\genie\harness\`
- 本机无系统 Python，脚本用 node（`D:\code\env\node-v24.13.1-win-x64`）或 uv 环境

## 4. git 纪律

沿用全局指令的 git/gh 规范（双账户、commit 信息精简、并行期逐文件点名 add、commit 前核对 staged 集合）。推送前除敏感扫描外，还要确认 `plugins/private/` 下没有以普通文件夹形式存在的插件（§2.1）。本仓归属 **Momojie-S**；remote 走 `github-momojie` host。
