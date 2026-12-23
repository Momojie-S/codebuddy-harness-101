# codebuddy-harness-101

个人 CodeBuddy / WorkBuddy Code（腾讯官方 harness）插件开发集。插件以普通目录存放在 `plugins/` 下，本地开发市场安装；发布时再拆独立仓。

> 官方名称：安装包与注册表显示 **WorkBuddy Code CN**（`product.json` 的 `nameLong` / `win32NameVersion`），短名 **CodeBuddy CN**，可执行文件 `CodeBuddy CN.exe`、命令行入口 `buddycn`，配置目录 `~/.codebuddy`。本仓名沿用大家习惯叫法 `codebuddy`。

## 插件目录

| 插件 | 路径 | 作用 |
|------|------|------|
| codebuddy-agents-local（0.1.0：待装机实测） | `plugins/codebuddy-agents-local`（子模块，源码归 `Momojie-S/codebuddy-agents-local`） | 会话启动时把 workspace 的 `AGENTS.local.md`（个人指令，gitignore 不提交）注入模型上下文：SessionStart 钩子读文件经 `additionalContext` 注入，补齐原生不加载该文件的缺口 |

## 私有插件 / 第三方

| 插件 | 路径 | 作用 |
|------|------|------|
| （暂无） | `plugins/private/` | 私有插件（不发布，环境钉死本机） |
| （暂无） | `plugins/third-party/` | 三方插件（他人源码，参考/收录） |

## 使用心得笔记

（暂无——`docs/official-usage/` 待首篇；调研笔记在 `docs/research/`）
