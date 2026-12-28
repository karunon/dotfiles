import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { setSystemPromptSection } from "./lib/system-prompt.ts";

interface PermissionRule {
  id?: string;
  effect: "allow" | "ask" | "deny";
  tool?: string | string[];
  command?: string;
  path?: string;
  reason?: string;
  enabled?: boolean;
}

interface PermissionConfig {
  defaultEffect?: "allow" | "ask" | "deny";
  rules?: PermissionRule[];
}

interface ToolContext {
  toolName: string;
  input: Record<string, unknown>;
  cwd: string;
}

const DEFAULT_CONFIG: Required<PermissionConfig> = { defaultEffect: "allow", rules: [] };

const readJson = (filePath: string): Partial<PermissionConfig> => {
  try {
    return fs.existsSync(filePath) ? (JSON.parse(fs.readFileSync(filePath, "utf-8")) as Partial<PermissionConfig>) : {};
  } catch {
    return {};
  }
};

const writeJson = (filePath: string, config: PermissionConfig): void => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf-8");
};

const globalConfigPath = (): string => path.join(getAgentDir(), "permissions.json");
const projectConfigPath = (cwd: string): string => path.join(cwd, ".pi", "permissions.json");

const loadConfig = (cwd: string): Required<PermissionConfig> => {
  const global = readJson(globalConfigPath());
  const project = readJson(projectConfigPath(cwd));
  return {
    ...DEFAULT_CONFIG,
    ...global,
    ...project,
    rules: [...(global.rules ?? []), ...(project.rules ?? [])],
  };
};

const toArray = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

const wildcardToRegExp = (pattern: string): RegExp =>
  new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i");

const matchesPattern = (pattern: string | undefined, value: string): boolean =>
  !pattern || pattern === "*" || wildcardToRegExp(pattern).test(value);

const expandHome = (value: string): string =>
  value === "~" ? os.homedir() : value.startsWith("~/") ? path.join(os.homedir(), value.slice(2)) : value;

const resolveToolPath = (cwd: string, rawPath: unknown): string | undefined => {
  if (typeof rawPath !== "string" || !rawPath.trim()) return undefined;
  const normalized = rawPath.startsWith("@") ? rawPath.slice(1) : rawPath;
  return path.resolve(cwd, expandHome(normalized));
};

const targetPathFromInput = ({ toolName, input, cwd }: ToolContext): string | undefined => {
  if (!["read", "write", "edit", "ls", "grep", "find"].includes(toolName)) return undefined;
  return resolveToolPath(cwd, input.path ?? input.file_path);
};

const commandFromInput = ({ toolName, input }: ToolContext): string | undefined => {
  if (toolName === "bash" || toolName === "container_bash") return typeof input.command === "string" ? input.command : undefined;
  if (toolName === "background_bash" && input.action === "start") return typeof input.command === "string" ? input.command : undefined;
  return undefined;
};

const ruleMatchesTool = (rule: PermissionRule, toolName: string): boolean => {
  const tools = toArray(rule.tool);
  return tools.length === 0 || tools.some((tool) => matchesPattern(tool, toolName));
};

const compileRegex = (pattern: string): RegExp | undefined => {
  try {
    return new RegExp(pattern, "i");
  } catch {
    return undefined;
  }
};

const ruleMatchesCommand = (rule: PermissionRule, command: string | undefined): boolean => {
  if (!rule.command) return true;
  if (command === undefined) return false;
  const regex = compileRegex(rule.command);
  return regex ? regex.test(command) : command.includes(rule.command);
};

const ruleMatchesPath = (rule: PermissionRule, targetPath: string | undefined, cwd: string): boolean => {
  if (!rule.path) return true;
  if (!targetPath) return false;
  const expanded = expandHome(rule.path);
  const patternPath = path.isAbsolute(expanded) ? expanded : path.resolve(cwd, expanded);
  return matchesPattern(patternPath, targetPath);
};

const matchingRules = (config: Required<PermissionConfig>, context: ToolContext): PermissionRule[] => {
  const command = commandFromInput(context);
  const targetPath = targetPathFromInput(context);
  return config.rules.filter(
    (rule) =>
      rule.enabled !== false &&
      ruleMatchesTool(rule, context.toolName) &&
      ruleMatchesCommand(rule, command) &&
      ruleMatchesPath(rule, targetPath, context.cwd),
  );
};

const strongestRule = (rules: PermissionRule[], defaultEffect: PermissionRule["effect"]): PermissionRule => {
  const rank = { allow: 0, ask: 1, deny: 2 } as const;
  return rules.reduce<PermissionRule>((best, rule) => (rank[rule.effect] >= rank[best.effect] ? rule : best), { effect: defaultEffect });
};

const textBeforeToolCall = (ctx: ExtensionContext, toolCallId: string): string | undefined => {
  const entries = ctx.sessionManager.getBranch();
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;

    const content = entry.message.content;
    const toolIndex = content.findIndex((part) => part.type === "toolCall" && part.id === toolCallId);
    const relevantContent = toolIndex >= 0 ? content.slice(0, toolIndex) : content;
    const text = relevantContent
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n")
      .replace(/```[\s\S]*?```/g, "[code]")
      .replace(/\s+/g, " ")
      .trim();

    if (!text) continue;
    return text.length > 320 ? `${text.slice(0, 317)}...` : text;
  }

  return undefined;
};

const describeDecision = (rule: PermissionRule, context: ToolContext, agentReason?: string): string => {
  const command = commandFromInput(context);
  const targetPath = targetPathFromInput(context);
  return [
    `Rule: ${rule.id ?? "(unnamed)"}`,
    `Effect: ${rule.effect}`,
    rule.reason ? `Reason: ${rule.reason}` : undefined,
    `Tool: ${context.toolName}`,
    command ? `Command: ${command}` : undefined,
    targetPath ? `Path: ${targetPath}` : undefined,
    agentReason ? `Agent reason: ${agentReason}` : undefined,
  ]
    .filter(Boolean)
    .join("\n");
};

const normalizeToolPath = (rawPath: unknown, cwd: string): string | undefined => {
  if (typeof rawPath !== "string" || rawPath.trim() === "") return undefined;
  const input = rawPath.trim().startsWith("@") ? rawPath.trim().slice(1) : rawPath.trim();
  return path.resolve(cwd, expandHome(input));
};

const pathComponents = (filePath: string): string[] => filePath.split(path.sep).filter(Boolean);

const isProtectedPath = (filePath: string): string | undefined => {
  const home = os.homedir();
  const base = path.basename(filePath);
  const components = pathComponents(filePath);

  if (components.includes(".git")) return ".git";
  if (components.includes("node_modules")) return "node_modules";

  if (base.startsWith(".env") && !/\.(example|sample|template)$/i.test(base)) return ".env";
  if ([".npmrc", ".netrc", "auth.json"].includes(base)) return base;
  if (/^(id_rsa|id_dsa|id_ecdsa|id_ed25519)(\.pub)?$/.test(base)) return "SSH private/public key";

  const protectedHomeDirs = [".ssh", ".gnupg", ".aws", ".config/gcloud", ".kube"];
  for (const protectedDir of protectedHomeDirs) {
    const protectedPath = path.join(home, protectedDir);
    if (filePath === protectedPath || filePath.startsWith(`${protectedPath}${path.sep}`)) {
      return protectedDir;
    }
  }

  if (filePath === path.join(home, ".pi", "agent", "auth.json")) return "pi auth.json";

  return undefined;
};

const appendProjectRule = (cwd: string, rule: PermissionRule): void => {
  const filePath = projectConfigPath(cwd);
  const current = readJson(filePath);
  writeJson(filePath, { ...current, rules: [...(current.rules ?? []), rule] });
};

export default function permissionRules(pi: ExtensionAPI): void {
  pi.registerCommand("permissions", {
    description: "List or add permission rules (usage: /permissions list|add-deny <tool> <regex>|add-ask <tool> <regex>)",
    handler: async (args, ctx) => {
      const [action, tool, ...patternParts] = args.trim().split(/\s+/);
      if (!action || action === "list") {
        const config = loadConfig(ctx.cwd);
        const lines = config.rules.map(
          (rule, index) => `${index + 1}. ${rule.enabled === false ? "disabled " : ""}${rule.effect} tool=${toArray(rule.tool).join("|") || "*"} command=${rule.command ?? "*"} path=${rule.path ?? "*"}${rule.reason ? ` — ${rule.reason}` : ""}`,
        );
        ctx.ui.notify(lines.length ? lines.join("\n") : "No permission rules configured.", "info");
        return;
      }

      if ((action === "add-deny" || action === "add-ask") && tool && patternParts.length > 0) {
        const rule: PermissionRule = {
          id: `${action}-${tool}-${Date.now().toString(36)}`,
          effect: action === "add-deny" ? "deny" : "ask",
          tool,
          command: patternParts.join(" "),
          reason: "Added from /permissions command",
        };
        appendProjectRule(ctx.cwd, rule);
        ctx.ui.notify(`Added project permission rule in ${projectConfigPath(ctx.cwd)}.`, "info");
        return;
      }

      ctx.ui.notify("Usage: /permissions list|add-deny <tool> <command-regex>|add-ask <tool> <command-regex>", "error");
    },
  });

  pi.registerTool({
    name: "permission_rules",
    label: "Permission Rules",
    description: "Inspect active permission rules. Use to understand why a tool call may be blocked or require approval.",
    parameters: Type.Object({
      action: StringEnum(["list"] as const),
    }),
    async execute(_id, _params, _signal, _onUpdate, ctx) {
      const config = loadConfig(ctx.cwd);
      return { content: [{ type: "text", text: JSON.stringify(config, null, 2) }], details: config };
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName === "write" || event.toolName === "edit") {
      const targetPath = normalizeToolPath(event.input.path ?? event.input.file_path, ctx.cwd);
      if (targetPath) {
        const protectedReason = isProtectedPath(targetPath);
        if (protectedReason) {
          if (ctx.hasUI) {
            ctx.ui.notify(`Blocked ${event.toolName} to protected path: ${targetPath}`, "warning");
          }
          return { block: true, reason: `Protected path blocked (${protectedReason}): ${targetPath}` };
        }
      }
    }

    const context: ToolContext = { toolName: event.toolName, input: event.input as Record<string, unknown>, cwd: ctx.cwd };
    const config = loadConfig(ctx.cwd);
    const rule = strongestRule(matchingRules(config, context), config.defaultEffect);
    if (rule.effect === "allow") return;

    const agentReason = textBeforeToolCall(ctx, event.toolCallId);
    if (rule.effect === "deny") {
      return { block: true, reason: rule.reason ?? describeDecision(rule, context, agentReason) };
    }
    if (!ctx.hasUI) {
      return { block: true, reason: `Permission rule requires approval but UI is unavailable.\n${describeDecision(rule, context, agentReason)}` };
    }
    const ok = await ctx.ui.confirm(
      "Permission rule approval",
      `${describeDecision(rule, context, agentReason)}\n\nAllow this tool call?`,
    );
    if (!ok) return { block: true, reason: `Denied by permission rule. ${rule.reason ?? ""}`.trim() };
  });

  pi.on("before_agent_start", async (event) => {
    setSystemPromptSection(
      event,
      "command-approval-rationale",
      [
        "## Command approval rationale",
        "When using bash, background_bash, or container_bash, include a concise one-sentence reason immediately before the tool call.",
        "The approval dialog may show this reason to the user. Keep it factual and do not reveal hidden chain-of-thought.",
      ].join("\n"),
    );
  });
}
