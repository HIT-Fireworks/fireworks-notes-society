import { spawn } from "node:child_process";
import { once } from "node:events";
import { constants } from "node:os";

const [stage, ...args] = process.argv.slice(2);
const started = performance.now();
const log = (event) => {
  const seconds = Math.floor((performance.now() - started) / 1000);
  console.log(`[docs:build:${stage}] ${event} elapsed=${seconds}s`);
};

const child = spawn(process.execPath, args, { stdio: "inherit" });
const forward = (signal) => child.kill(signal);
process.once("SIGINT", forward);
process.once("SIGTERM", forward);
const timer = setInterval(() => log("running"), 30_000);
try {
  log("start");
  const [code, signal] = await once(child, "close");
  process.exitCode = code ?? (128 + constants.signals[signal]);
  log(signal ?? `exit=${code}`);
} finally {
  clearInterval(timer);
  process.off("SIGINT", forward);
  process.off("SIGTERM", forward);
}
