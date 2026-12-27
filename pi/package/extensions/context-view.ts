import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";

const formatTokens = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return "?";
  if (value < 1000) return `${Math.round(value)}`;
  if (value < 1_000_000) return `${(value / 1000).toFixed(1)}k`;
  return `${(value / 1_000_000).toFixed(1)}M`;
};

const formatChars = (chars: number): string => `${chars} chars (~${Math.ceil(chars / 4)} tok)`;

const sectionLines = (ctx: ExtensionCommandContext): string[] => {
  const options = ctx.getSystemPromptOptions();
  const lines: string[] = [];

  const prompt = ctx.getSystemPrompt();
  lines.push(`system prompt: ${formatChars(prompt.length)}${options.forceSystemPrompt ? " (forced)" : ""}`);

  const sections = Object.entries(options.sections ?? {});
  if (sections.length > 0) {
    const rendered = sections
      .map(([name, content]) => `${name}=${formatTokens(Math.ceil(content.length / 4))}`)
      .join(" ");
    lines.push(`  sections: ${rendered}`);
  }

  const contextFiles = options.contextFiles ?? [];
  if (contextFiles.length > 0) {
    const rendered = contextFiles
      .map((file) => `${file.path} (${formatTokens(Math.ceil(file.content.length / 4))})`)
      .join(", ");
    lines.push(`  context files: ${rendered}`);
  }

  const skills = options.skills ?? [];
  if (skills.length > 0) {
    lines.push(`  skills: ${skills.map((skill) => skill.name).join(", ")}`);
  }

  const tools = options.selectedTools ?? [];
  const hidden = options.hiddenTools ?? [];
  lines.push(`  tools: ${tools.length} active${hidden.length > 0 ? `, ${hidden.length} hidden` : ""}`);
  if (tools.length > 0) lines.push(`    ${tools.join(", ")}`);

  if (options.appendSystemPrompt) {
    lines.push(`  append-system-prompt: ${formatChars(options.appendSystemPrompt.length)}`);
  }

  return lines;
};

const sessionLines = (ctx: ExtensionCommandContext): string[] => {
  const branch = ctx.sessionManager.getBranch();
  const contextEntries = ctx.sessionManager.buildContextEntries();

  const roles: Record<string, number> = {};
  let compactions = 0;
  let customMessages = 0;

  for (const entry of contextEntries) {
    if (entry.type === "message") {
      const role = entry.message.role;
      roles[role] = (roles[role] ?? 0) + 1;
    } else if (entry.type === "custom_message") {
      customMessages += 1;
    } else if (entry.type === "compaction") {
      compactions += 1;
    }
  }

  const roleSummary = Object.entries(roles)
    .map(([role, count]) => `${role}=${count}`)
    .join(" ");
  const extras = [
    roleSummary,
    customMessages > 0 ? `custom=${customMessages}` : "",
    compactions > 0 ? `compactions=${compactions}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const lines = [
    `session: ${branch.length} branch entries, ${contextEntries.length} in context`,
    `  messages: ${extras || "none"}`,
  ];

  let input = 0;
  let output = 0;
  let cacheRead = 0;
  let cacheWrite = 0;
  let cost = 0;

  for (const entry of branch) {
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;
    const usage = entry.message.usage;
    input += usage?.input ?? 0;
    output += usage?.output ?? 0;
    cacheRead += usage?.cacheRead ?? 0;
    cacheWrite += usage?.cacheWrite ?? 0;
    cost += usage?.cost?.total ?? 0;
  }

  lines.push(
    `  totals: input=${formatTokens(input)} output=${formatTokens(output)} cacheRead=${formatTokens(cacheRead)} cacheWrite=${formatTokens(cacheWrite)} cost=$${cost.toFixed(4)}`,
  );

  return lines;
};

const renderContext = (ctx: ExtensionCommandContext): string => {
  const lines: string[] = [];
  const model = ctx.model;
  const usage = ctx.getContextUsage();

  lines.push(
    model
      ? `model: ${model.provider}/${model.id} (${model.name}), contextWindow=${formatTokens(model.contextWindow)}`
      : "model: none",
  );

  if (usage) {
    const percent = usage.percent === null ? "?" : `${usage.percent.toFixed(1)}%`;
    lines.push(
      `context: ${formatTokens(usage.tokens)} / ${formatTokens(usage.contextWindow)} (${percent})${usage.tokens === null ? " · waiting for next response" : ""}`,
    );
  } else {
    lines.push("context: unavailable");
  }

  lines.push(...sectionLines(ctx));
  lines.push(...sessionLines(ctx));
  return lines.join("\n");
};

export default function contextView(pi: ExtensionAPI): void {
  pi.registerCommand("context", {
    description: "Show context usage, system prompt sections, tools, skills, and session composition",
    handler: async (_args, ctx) => {
      ctx.ui.notify(renderContext(ctx), "info");
    },
  });
}
