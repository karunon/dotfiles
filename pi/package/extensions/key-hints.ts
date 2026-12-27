import {
  FooterComponent,
  type ExtensionAPI,
  type ExtensionContext,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import {
  getKeybindings,
  truncateToWidth,
  type Component,
  type TUI,
  type TuiMouseEvent,
  type TuiMouseEventResult,
} from "@earendil-works/pi-tui";

const isMac = process.platform === "darwin";

function formatKey(key: string): string {
  return key
    .split("+")
    .map((part) => {
      switch (part.toLowerCase()) {
        case "super":
          return isMac ? "⌘" : "Super";
        case "ctrl":
          return "Ctrl";
        case "shift":
          return "Shift";
        case "alt":
          return isMac ? "Option" : "Alt";
        case "enter":
        case "return":
          return "Enter";
        default:
          return part.length === 1 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1);
      }
    })
    .join("+");
}

function configuredKeys(action: "tui.input.submit" | "tui.input.newLine"): string[] {
  return getKeybindings().getKeys(action).map(formatKey);
}

function compactHint(): string {
  const submit = configuredKeys("tui.input.submit");
  const primary = submit.find((key) => key.startsWith("⌘")) ?? submit[0] ?? "Enter";
  return `${primary} submit`;
}

function expandedHint(): string {
  const newLine = configuredKeys("tui.input.newLine");
  const submit = configuredKeys("tui.input.submit");
  const parts: string[] = [];
  if (newLine.length > 0) parts.push(`${newLine.join(" / ")} newline`);
  if (submit.length > 0) parts.push(`${submit.join(" / ")} submit`);
  return parts.join(" · ");
}

function shortHint(): string {
  const newLine = configuredKeys("tui.input.newLine").filter((key) => key === "Enter" || key === "Shift+Enter");
  const submit = configuredKeys("tui.input.submit").filter(
    (key) => key === "Ctrl+Enter" || key === "⌘+Enter" || key === "Super+Enter",
  );
  const parts: string[] = [];
  if (newLine.length > 0) parts.push(`${newLine.join(" / ")} newline`);
  if (submit.length > 0) parts.push(`${submit.join(" / ")} submit`);
  return parts.join(" · ");
}

function fitHint(width: number, candidates: string[], theme: Theme): string {
  const nonEmpty = candidates.filter((candidate) => candidate.length > 0);
  for (const candidate of nonEmpty) {
    const line = theme.fg("dim", candidate);
    if (truncateToWidth(line, width, "") === line) return line;
  }
  return truncateToWidth(theme.fg("dim", nonEmpty[nonEmpty.length - 1] ?? ""), width, "");
}

class EmptyComponent implements Component {
  render(): string[] {
    return [];
  }

  invalidate(): void {}
}

function findFooterComponent(root: unknown): FooterComponent | undefined {
  if (root instanceof FooterComponent) return root;
  if (!root || typeof root !== "object") return undefined;
  if ((root as { constructor?: { name?: string } }).constructor?.name === "FooterComponent") {
    return root as FooterComponent;
  }
  const children = (root as { children?: unknown }).children;
  if (!Array.isArray(children)) return undefined;
  for (const child of children) {
    const found = findFooterComponent(child);
    if (found) return found;
  }
  return undefined;
}

class KeyHintFooter implements Component {
  private hovered = false;
  private hintLineIndex = -1;

  constructor(
    private readonly builtIn: FooterComponent,
    private readonly tui: TUI,
    private readonly theme: Theme,
  ) {}

  render(width: number): string[] {
    const lines = [...this.builtIn.render(width)];
    const candidates = this.hovered
      ? [expandedHint(), shortHint(), compactHint()]
      : [compactHint()];
    lines.push(fitHint(width, candidates, this.theme));
    this.hintLineIndex = lines.length - 1;
    return lines;
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    const onHint = event.y === this.hintLineIndex;

    if (event.type === "move") {
      if (onHint) {
        if (!this.hovered) {
          this.hovered = true;
          this.tui.requestRender();
        }
        return { handled: true };
      }
      if (this.hovered) {
        this.hovered = false;
        this.tui.requestRender();
        return { handled: true };
      }
      return undefined;
    }

    // tmux only forwards button-motion mouse events, so hover is unavailable there.
    // Clicking the hint toggles it as a fallback.
    if (onHint && event.type === "click" && event.button === "left") {
      this.hovered = !this.hovered;
      this.tui.requestRender();
      return { handled: true };
    }

    return undefined;
  }

  invalidate(): void {
    this.builtIn.invalidate();
  }
}

export default function keyHints(pi: ExtensionAPI): void {
  let builtInFooter: FooterComponent | undefined;

  function install(ctx: ExtensionContext): void {
    if (!ctx.hasUI || ctx.mode !== "tui") return;

    if (!builtInFooter) {
      // The built-in footer is not exposed through ExtensionUIContext, but it is
      // mounted in the TUI tree. Capture it once so we can wrap it instead of
      // reimplementing its session, usage, and extension-status rendering.
      ctx.ui.setWidget("key-hints-probe", (tui) => {
        builtInFooter = findFooterComponent(tui);
        return new EmptyComponent();
      });
      ctx.ui.setWidget("key-hints-probe", undefined);
    }

    if (!builtInFooter) {
      ctx.ui.setStatus("key-hints", ctx.ui.theme.fg("dim", compactHint()));
      return;
    }

    ctx.ui.setStatus("key-hints", undefined);
    const footer = builtInFooter;
    ctx.ui.setFooter((tui, theme) => new KeyHintFooter(footer, tui, theme));
  }

  pi.on("session_start", (_event, ctx) => install(ctx));
}
