# codebuddy-agents-local 设计总览

> 目标一页讲完；真正的分叉决策只记这里不拆 ADR（后续出现再升格）。

## 目标

workspace 的 `AGENTS.local.md`（个人指令，gitignore 不提交）在会话启动时自动进入模型上下文——补齐 CodeBuddy / WorkBuddy Code 原生不加载该文件的缺口：原生指令加载器只认用户级 `~/.codebuddy/CODEBUDDY.md`、workspace 的 `AGENTS.md` / `CODEBUDDY.md` / `CODEBUDDY.local.md`（候选名单实测），`AGENTS.local.md` 零命中。

## 非目标

- 不做会话中逐轮刷新（文件改了要新会话才生效——对齐 AGENTS.md 一次加载语义）
- 不支持多文件/通配/自定义文件名（单文件 `AGENTS.local.md`，v0.1 够用）
- 不兼容 `CLAUDE.local.md` 等别名
- 不解决「用户级钩子 vs 插件钩子」的优先级（本插件走插件通道，与 `~/.codebuddy/settings.json` 里的用户级 SessionStart 钩子是两条独立通道；同装会注入两次，二选一）

## 工作原理

```
会话启动(startup/resume/clear/compact/compact 等) → CodeBuddy 触发 SessionStart(省略 matcher = 全来源)
  → 钩子进程:cwd 是 C:\Users\Administrator(不是 workspace!),工作区路径在环境变量 CODEBUDDY_PROJECT_DIR
  → node scripts/inject-agents-local.mjs,stdin 收 { hook_event_name, session_id, source, ... }
  → 从 CODEBUDDY_PROJECT_DIR 向上逐级找 AGENTS.local.md(遇含 .git 的项目根或文件系统根停止)
  → 找到且非空:stdout {suppressOutput:true, hookSpecificOutput:{hookEventName:"SessionStart", additionalContext:"说明头+文件内容"}}
  → CodeBuddy 把 additionalContext 注入模型上下文(collectHookContextOutput 收进 hook context)
  → 文件不存在/空/读失败:stdout {suppressOutput:true} 静默放行
```

## 关键决策

- **D1 SessionStart 而非 UserPromptSubmit**：会话级指令注入一次即可；UserPromptSubmit 逐轮触发，重复注入烧 token，且该事件还有拦截 prompt 的能力，风险面大。SessionStart 在首轮、首次模型调用前注入，正合「指令」语义。
- **D2 省略 matcher（全来源）**：`*` 匹配全部 source，startup/resume/clear/compact 后都（重新）注入，避免 /clear 或 compact 之后指令丢失。resume 重复问题由会话本身已有内容去重兜底（若宿主不去重，重复注一次也只是多几行）。
- **D3 `additionalContext` JSON，而非裸 stdout**：CodeBuddy 与 ZCode 不同，裸 stdout 在 `suppressOutput` 不为 true 时也会被 `collectHookContextOutput` 收进上下文（`stdout && !suppressOutput`）；显式走 `hookSpecificOutput.additionalContext` 并设 `suppressOutput:true`，避免说明头被当命令输出多渲染一遍。
- **D4 向上搜索 + `.git` 封底**：对齐原生 AGENTS.md「从 cwd 向上到项目根」的语义，会话开在子目录也生效；`.git` 目录作项目根标志，越过根不再外溢。
- **D5 24,000 字符自截断**：CodeBuddy 对 additionalContext 未发现固定截断上限，自设 24000 字符上限并附显式标记，防止超大文件挤占上下文。
- **D6 失败即放行**：脚本内部任何异常都输出 `{"suppressOutput":true}`——钩子挂了只退回「无注入」的原生行为，绝不影响会话启动。
- **D7 走插件通道而非用户级 settings.json**：插件自带 hooks，安装即生效、不污染全局 `~/.codebuddy/settings.json`；先前在本机临时装过的用户级钩子（`~/.codebuddy/hooks/inject-agents-local.js`）功能等价，装本插件后应撤掉，避免双重注入。

## 边界与限制

- 单条注入上限 24,000 字符；超长文件尾部进不了上下文，上下文里只有显式标记提示
- 会话中修改 `AGENTS.local.md` 不刷新，需新会话（D2 的代价）
- 只透传文件内容，不做解析/分段；BOM 去除、CRLF 归一为 LF 后注入
- 钩子解释器依赖 node 在 PATH
- 工作区路径只认环境变量 `CODEBUDDY_PROJECT_DIR` / `CLAUDE_PROJECT_DIR`（stdin 不带 cwd），从别的客户端调用时需自行带上这两个变量之一

## 验证状态

- 单元测试 10 项（`node test-agents-local.mjs`）：放行（空 stdin/坏 JSON/无文件/空白文件）、命中注入、子目录向上、环境变量优先与回退、超长截断、BOM-CRLF、脚本入口端到端
- 待验证：装进本机 CodeBuddy（`--plugin-dir` 或桌面版插件市场）后，新开会话实测能复述 `AGENTS.local.md`
