import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const POLL_MS = 30_000;

const themeCandidates = (appearance: "dark" | "light"): string[] => {
  if (appearance === "dark") {
    const custom = process.env.PI_THEME_DARK;
    return custom
      ? [custom, "transparent-dark", "tokyo-night-transparent", "dark"]
      : ["transparent-dark", "tokyo-night-transparent", "dark"];
  }
  const custom = process.env.PI_THEME_LIGHT;
  return custom ? [custom, "transparent-light", "light"] : ["transparent-light", "light"];
};

const detectAppearance = async (pi: ExtensionAPI): Promise<"dark" | "light" | undefined> => {
  const result = await pi.exec("defaults", ["read", "-g", "AppleInterfaceStyle"], { timeout: 5_000 });
  if (result.code === 0) return result.stdout.trim().toLowerCase() === "dark" ? "dark" : "light";
  if (/does not exist/i.test(result.stderr)) return "light";
  return undefined;
};

export default function macThemeSync(pi: ExtensionAPI): void {
  if (process.env.PI_MAC_THEME_SYNC === "0") return;
  if (process.platform !== "darwin") return;

  let appliedAppearance: "dark" | "light" | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let checking = false;

  const apply = async (ctx: ExtensionContext): Promise<void> => {
    if (!ctx.hasUI || checking) return;
    checking = true;
    try {
      const appearance = await detectAppearance(pi);
      if (!appearance || appearance === appliedAppearance) return;

      const available = new Set(ctx.ui.getAllThemes().map((theme) => theme.name));
      const name = themeCandidates(appearance).find((candidate) => available.has(candidate));
      if (!name) return;

      const result = ctx.ui.setTheme(name);
      if (result.success) appliedAppearance = appearance;
    } finally {
      checking = false;
    }
  };

  pi.on("session_start", async (_event, ctx) => {
    if (!ctx.hasUI) return;
    appliedAppearance = undefined;
    await apply(ctx);
    if (timer) clearInterval(timer);
    timer = setInterval(() => void apply(ctx), POLL_MS);
    (timer as { unref?: () => void }).unref?.();
  });

  pi.on("session_shutdown", async () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  });
}
