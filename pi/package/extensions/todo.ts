import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";

interface TodoItem {
  id: number;
  text: string;
  done: boolean;
}

interface TodoState {
  todos: TodoItem[];
  nextId: number;
}

interface TodoDetails {
  action: "list" | "add" | "toggle" | "remove" | "clear";
  todos: TodoItem[];
  nextId: number;
  error?: string;
}

const STATE_TYPE = "todo-state";

const TodoParams = Type.Object({
  action: StringEnum(["list", "add", "toggle", "remove", "clear"] as const),
  text: Type.Optional(Type.String({ description: "Todo text (required for add)" })),
  id: Type.Optional(Type.Number({ description: "Todo ID (required for toggle and remove)" })),
});

const snapshot = (state: TodoState): TodoState => ({
  todos: state.todos.map((todo) => ({ ...todo })),
  nextId: state.nextId,
});

const formatList = (todos: TodoItem[]): string =>
  todos.length === 0
    ? "No todos"
    : todos.map((todo) => `${todo.done ? "[x]" : "[ ]"} #${todo.id}: ${todo.text}`).join("\n");

const usage = "Usage: /todo [list|add <text>|done <id>|remove <id>|clear]";

export default function todoExtension(pi: ExtensionAPI): void {
  let state: TodoState = { todos: [], nextId: 1 };

  function persist(): void {
    pi.appendEntry<TodoState>(STATE_TYPE, snapshot(state));
  }

  function refresh(ctx: ExtensionContext): void {
    if (!ctx.hasUI) return;

    if (state.todos.length === 0) {
      ctx.ui.setStatus("todo", undefined);
      ctx.ui.setWidget("todo", undefined);
      return;
    }

    const done = state.todos.filter((todo) => todo.done).length;
    ctx.ui.setStatus(
      "todo",
      ctx.ui.theme.fg(done === state.todos.length ? "success" : "accent", `todo ${done}/${state.todos.length}`),
    );

    const visible = state.todos.slice(0, 8);
    const lines = visible.map((todo) => {
      const check = todo.done ? ctx.ui.theme.fg("success", "✓") : ctx.ui.theme.fg("dim", "○");
      const id = ctx.ui.theme.fg("accent", `#${todo.id}`);
      const text = todo.done ? ctx.ui.theme.fg("dim", todo.text) : ctx.ui.theme.fg("text", todo.text);
      return `${check} ${id} ${text}`;
    });
    if (state.todos.length > visible.length) {
      lines.push(ctx.ui.theme.fg("dim", `… ${state.todos.length - visible.length} more`));
    }
    ctx.ui.setWidget("todo", lines);
  }

  function restore(ctx: ExtensionContext): void {
    state = { todos: [], nextId: 1 };

    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type !== "custom" || entry.customType !== STATE_TYPE) continue;
      const data = entry.data as TodoState | undefined;
      if (!data || !Array.isArray(data.todos) || typeof data.nextId !== "number") continue;
      state = {
        todos: data.todos
          .filter(
            (todo): todo is TodoItem =>
              Boolean(todo) &&
              typeof todo.id === "number" &&
              typeof todo.text === "string" &&
              typeof todo.done === "boolean",
          )
          .map((todo) => ({ id: todo.id, text: todo.text, done: todo.done })),
        nextId: data.nextId,
      };
    }

    refresh(ctx);
  }

  function addTodo(text: string): TodoItem {
    const todo: TodoItem = { id: state.nextId++, text, done: false };
    state.todos.push(todo);
    return todo;
  }

  function setTodoDone(id: number, done: boolean): TodoItem | undefined {
    const todo = state.todos.find((item) => item.id === id);
    if (!todo) return undefined;
    todo.done = done;
    return todo;
  }

  function toggleTodo(id: number): TodoItem | undefined {
    const todo = state.todos.find((item) => item.id === id);
    if (!todo) return undefined;
    todo.done = !todo.done;
    return todo;
  }

  function removeTodo(id: number): boolean {
    const before = state.todos.length;
    state.todos = state.todos.filter((item) => item.id !== id);
    return state.todos.length !== before;
  }

  function clearTodos(): number {
    const count = state.todos.length;
    state.todos = [];
    state.nextId = 1;
    return count;
  }

  function errorResult(action: TodoDetails["action"], message: string) {
    return {
      content: [{ type: "text" as const, text: `Error: ${message}` }],
      details: { action, todos: snapshot(state).todos, nextId: state.nextId, error: message } as TodoDetails,
    };
  }

  pi.on("session_start", async (_event, ctx) => restore(ctx));
  pi.on("session_tree", async (_event, ctx) => restore(ctx));

  pi.registerTool({
    name: "todo",
    label: "Todo",
    description:
      "Manage the session todo list. Actions: list, add (text), toggle (id), remove (id), clear.",
    promptSnippet: "Manage the session todo list",
    promptGuidelines: [
      "Use todo to plan and track multi-step work; keep items small and mark them done as you complete them.",
    ],
    parameters: TodoParams,
    executionMode: "sequential",

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      switch (params.action) {
        case "list":
          return {
            content: [{ type: "text" as const, text: formatList(state.todos) }],
            details: { action: "list", todos: snapshot(state).todos, nextId: state.nextId } as TodoDetails,
          };

        case "add": {
          const text = params.text?.trim();
          if (!text) return errorResult("add", "text is required for add");
          const todo = addTodo(text);
          persist();
          refresh(ctx);
          return {
            content: [{ type: "text" as const, text: `Added todo #${todo.id}: ${todo.text}` }],
            details: { action: "add", todos: snapshot(state).todos, nextId: state.nextId } as TodoDetails,
          };
        }

        case "toggle": {
          if (params.id === undefined) return errorResult("toggle", "id is required for toggle");
          const todo = toggleTodo(params.id);
          if (!todo) return errorResult("toggle", `todo #${params.id} not found`);
          persist();
          refresh(ctx);
          return {
            content: [{ type: "text" as const, text: `Todo #${todo.id} ${todo.done ? "completed" : "reopened"}` }],
            details: { action: "toggle", todos: snapshot(state).todos, nextId: state.nextId } as TodoDetails,
          };
        }

        case "remove": {
          if (params.id === undefined) return errorResult("remove", "id is required for remove");
          if (!removeTodo(params.id)) return errorResult("remove", `todo #${params.id} not found`);
          persist();
          refresh(ctx);
          return {
            content: [{ type: "text" as const, text: `Removed todo #${params.id}` }],
            details: { action: "remove", todos: snapshot(state).todos, nextId: state.nextId } as TodoDetails,
          };
        }

        case "clear": {
          const count = clearTodos();
          persist();
          refresh(ctx);
          return {
            content: [{ type: "text" as const, text: `Cleared ${count} todo(s)` }],
            details: { action: "clear", todos: [], nextId: state.nextId } as TodoDetails,
          };
        }

        default:
          return errorResult("list", "unknown action");
      }
    },

    renderCall(args, theme) {
      let text = theme.fg("toolTitle", theme.bold("todo ")) + theme.fg("muted", String(args.action ?? ""));
      if (args.text) text += ` ${theme.fg("dim", `"${args.text}"`)}`;
      if (args.id !== undefined) text += ` ${theme.fg("accent", `#${args.id}`)}`;
      return new Text(text, 0, 0);
    },

    renderResult(result, { expanded }, theme) {
      const details = result.details as TodoDetails | undefined;
      if (!details) {
        const first = result.content[0];
        return new Text(first?.type === "text" ? first.text : "", 0, 0);
      }
      if (details.error) return new Text(theme.fg("error", `Error: ${details.error}`), 0, 0);
      if (details.todos.length === 0) return new Text(theme.fg("dim", "No todos"), 0, 0);

      const visible = expanded ? details.todos : details.todos.slice(0, 5);
      const lines = visible.map((todo) => {
        const check = todo.done ? theme.fg("success", "✓") : theme.fg("dim", "○");
        const text = todo.done ? theme.fg("dim", todo.text) : theme.fg("muted", todo.text);
        return `${check} ${theme.fg("accent", `#${todo.id}`)} ${text}`;
      });
      if (!expanded && details.todos.length > visible.length) {
        lines.push(theme.fg("dim", `… ${details.todos.length - visible.length} more`));
      }
      return new Text(lines.join("\n"), 0, 0);
    },
  });

  pi.registerCommand("todo", {
    description: "Show or manage the session todo list (usage: /todo [list|add <text>|done <id>|remove <id>|clear])",
    handler: async (args, ctx) => {
      const input = args.trim();
      if (!input || input.toLowerCase() === "list") {
        ctx.ui.notify(formatList(state.todos), "info");
        return;
      }

      const [command = "", ...rest] = input.split(/\s+/);
      const action = command.toLowerCase();
      const remainder = rest.join(" ").trim();

      if (action === "add") {
        if (!remainder) {
          ctx.ui.notify(usage, "warning");
          return;
        }
        const todo = addTodo(remainder);
        persist();
        refresh(ctx);
        ctx.ui.notify(`Added todo #${todo.id}: ${todo.text}`, "info");
        return;
      }

      if (action === "clear") {
        const count = clearTodos();
        persist();
        refresh(ctx);
        ctx.ui.notify(`Cleared ${count} todo(s)`, "info");
        return;
      }

      if (
        action === "done" ||
        action === "toggle" ||
        action === "reopen" ||
        action === "undone" ||
        action === "remove" ||
        action === "rm"
      ) {
        const id = Number.parseInt(remainder, 10);
        if (!Number.isInteger(id)) {
          ctx.ui.notify(usage, "warning");
          return;
        }

        if (action === "remove" || action === "rm") {
          if (!removeTodo(id)) {
            ctx.ui.notify(`Todo #${id} not found`, "warning");
            return;
          }
          persist();
          refresh(ctx);
          ctx.ui.notify(`Removed todo #${id}`, "info");
          return;
        }

        const todo =
          action === "toggle"
            ? toggleTodo(id)
            : setTodoDone(id, action === "done");
        if (!todo) {
          ctx.ui.notify(`Todo #${id} not found`, "warning");
          return;
        }
        persist();
        refresh(ctx);
        ctx.ui.notify(`Todo #${todo.id} ${todo.done ? "completed" : "reopened"}`, "info");
        return;
      }

      ctx.ui.notify(usage, "warning");
    },
  });
}
