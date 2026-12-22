#!/usr/bin/env node
// codebuddy-agents-local — CodeBuddy SessionStart 钩子
// 作用:CodeBuddy 原生只加载 workspace 的 AGENTS.md / CODEBUDDY.md / CODEBUDDY.local.md,
//      gitignore 的个人指令文件 AGENTS.local.md 没有任何加载通道;本钩子在会话启动时读
//      workspace 的 AGENTS.local.md,经 additionalContext 注入会话早期上下文
//      (机制见 docs/design/overview.md)。
// 契约(stdin): { hook_event_name:"SessionStart", session_id, transcript_path, source:"startup|resume|clear|compact", ... }
//       输入里没有 workspace 路径——workspace 取自环境变量 CODEBUDDY_PROJECT_DIR(退 CLAUDE_PROJECT_DIR、
//       stdin.cwd、进程 cwd)。
//       stdout: { suppressOutput:true, hookSpecificOutput: { hookEventName:"SessionStart",
//                 additionalContext:"<说明头+文件内容>" } }
//       文件不存在/空/读失败/任何解析失败都输出 {"suppressOutput":true} 静默放行。
// 上限:CodeBuddy 对 additionalContext 不做已知的固定截断;仍自设 24000 字符上限并加显式标记,
//      防止超长文件把上下文挤爆。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FILE_NAME = "AGENTS.local.md";
export const MAX_CHARS = 24000;
export const TRUNCATION_MARK = "\n\n[AGENTS.local.md 超过 24000 字符上限，已截断；完整内容请直接读文件]";

// workspace 定位 fallback 链:CODEBUDDY_PROJECT_DIR(钩子进程环境必带)→ CLAUDE_PROJECT_DIR →
// stdin.cwd(CodeBuddy 的 hook 输入当前不带,留作兼容)→ 进程 cwd
export function resolveWorkspaceDir(payload) {
  const env = process.env.CODEBUDDY_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR;
  if (typeof env === "string" && env.trim()) return env;
  const cwd = payload?.cwd;
  if (typeof cwd === "string" && cwd.trim()) return cwd;
  return process.cwd();
}

// 从 startDir 向上逐级找 AGENTS.local.md;每层先看文件、再看是否项目根——
// 遇到含 .git 的目录(项目根)或文件系统根停止,对齐原生 AGENTS.md 的向上搜索语义(越过根不再外溢)
export function findAgentsLocal(startDir) {
  let d = path.resolve(startDir);
  for (;;) {
    const f = path.join(d, FILE_NAME);
    try {
      if (fs.statSync(f).isFile()) return f;
    } catch { /* 该层没有,继续向上 */ }
    const parent = path.dirname(d);
    if (fs.existsSync(path.join(d, ".git")) || parent === d) return null;
    d = parent;
  }
}

// 说明头 + 文件正文(utf8,去 BOM,CRLF 归一 LF);总长超 MAX_CHARS 时截断并附显式标记
export function buildAdditionalContext(content) {
  const header = `以下是本 workspace 的 ${FILE_NAME} 内容（个人指令，gitignore 不提交；由 codebuddy-agents-local 插件在会话启动时注入）：\n\n`;
  const body = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  let ctx = header + body;
  if (ctx.length > MAX_CHARS) {
    ctx = ctx.slice(0, MAX_CHARS - TRUNCATION_MARK.length) + TRUNCATION_MARK;
  }
  return ctx;
}

export function buildHookResponse(rawText) {
  const passthrough = JSON.stringify({ suppressOutput: true });
  let payload = {};
  if (rawText && rawText.trim()) {
    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = {};
    }
  }
  let file;
  try {
    file = findAgentsLocal(resolveWorkspaceDir(payload));
  } catch {
    return passthrough;
  }
  if (!file) return passthrough;
  let content;
  try {
    content = fs.readFileSync(file, "utf8");
  } catch {
    return passthrough;
  }
  if (!content.trim()) return passthrough;
  return JSON.stringify({
    suppressOutput: true,
    hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: buildAdditionalContext(content) },
  });
}

// 直接执行时才读 stdin(被 test import 时不跑主流程)
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let raw = "";
  try {
    raw = fs.readFileSync(0, "utf8");
  } catch { /* 无 stdin,放行 */ }
  process.stdout.write(buildHookResponse(raw));
}
