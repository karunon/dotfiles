import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

interface CommandSpec {
  command: string;
  args: string[];
}

const findExecutable = (name: string): string | undefined => {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, name);
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Keep searching the remaining PATH entries.
    }
  }
  return undefined;
};

const resolveCommand = (): CommandSpec | undefined => {
  if (process.platform === "darwin") {
    const command = findExecutable("caffeinate");
    return command ? { command, args: ["-i"] } : undefined;
  }

  if (process.platform === "linux") {
    const command = findExecutable("systemd-inhibit");
    return command
      ? {
          command,
          args: [
            "--what=idle:sleep",
            "--who=pi",
            "--why=Pi agent is running",
            "--mode=block",
            "sleep",
            "infinity",
          ],
        }
      : undefined;
  }

  return undefined;
};

export default function caffeinate(pi: ExtensionAPI): void {
  if (process.env.PI_CAFFEINATE === "0") return;

  let child: ChildProcess | undefined;

  const stop = (): void => {
    if (!child) return;
    const running = child;
    child = undefined;
    try {
      running.kill();
    } catch {
      // The process already exited.
    }
  };

  const start = (): void => {
    if (child) return;
    const spec = resolveCommand();
    if (!spec) return;

    const spawned = spawn(spec.command, spec.args, { stdio: "ignore" });
    child = spawned;
    spawned.once("error", () => {
      if (child === spawned) child = undefined;
    });
    spawned.once("exit", () => {
      if (child === spawned) child = undefined;
    });
  };

  pi.on("agent_start", async () => start());
  pi.on("agent_settled", async () => stop());
  pi.on("session_shutdown", async () => stop());
  process.once("exit", stop);
}
