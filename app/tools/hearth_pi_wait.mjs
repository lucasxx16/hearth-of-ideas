import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { Type } from "typebox";

const ttl = 12_000;
const dialogTimeout = 120_000;

// One small receipt per real dialog. Neither the question nor the answer leaves Pi.
function watch(root, url, windowKey) {
  const dir = join(root, "action-inbox");
  const id = "pi-" + randomUUID();
  const dest = join(dir, id + ".json");
  const tmp = join(dir, id + ".tmp");
  const publish = (state = "pending") => {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(tmp, JSON.stringify({
        schema: 1, id, app: "pi", kind: "question", title: "Pi is waiting for your answer",
        detail: "Reply in the Pi session opened from Hearth.",
        url, expires_at: Date.now() + ttl, state, window_key: windowKey, updated_at: Date.now(),
      }), { flag: "wx" });
      renameSync(tmp, dest);
    } catch {
      try { rmSync(tmp, { force: true }); } catch {}
    }
  };
  publish();
  const pulse = setInterval(publish, 4000);
  pulse.unref();
  let ended = false;
  return (outcome) => {
    if (ended) return;
    ended = true;
    clearInterval(pulse);
    publish(outcome);
  };
}

// Archive a coarse lifecycle only. Do not read or persist the user's prompt,
 // model output, workspace name, provider credentials, or terminal transcript.
function taskReceipt(root) {
  const dir = join(root, "action-inbox");
  const id = "pi-task-" + randomUUID();
  const dest = join(dir, id + ".json");
  const tmp = dest + ".tmp";
  return (state) => {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(tmp, JSON.stringify({ schema: 1, id, app: "pi", title: "Pi task",
        url: "", state, updated_at: Date.now() }), { flag: "wx" });
      renameSync(tmp, dest);
    } catch { try { rmSync(tmp, { force: true }); } catch {} }
  };
}

export default function (pi) {
  const root = process.env.HEARTH_PI_RECEIPT_ROOT;
  if (!root || !isAbsolute(root)) return;
  const url = process.env.HEARTH_PI_TASK_URL || "";
  const envKey = process.env.HEARTH_PI_WINDOW_KEY;
  const windowKey = /^[0-9a-f]{32}$/.test(envKey ?? "") ? envKey : undefined;
  const active = new Set();
  const leaseId = randomUUID().replaceAll("-", "");
  const leaseDir = join(root, "pi-motion");
  const lease = join(leaseDir, leaseId + ".json");
  let phase = "idle", at = Date.now(), sawAgentEnd = false, goodEnd = false, live = false;
  let recordTask = null, taskEnd = "task_unconfirmed";
  const publish = () => {
    const tmp = lease + ".tmp";
    try {
      mkdirSync(leaseDir, { recursive: true });
      writeFileSync(tmp, JSON.stringify({schema: 1, id: leaseId, phase, at, expires_at: Date.now() + ttl}), { flag: "wx" });
      renameSync(tmp, lease);
    } catch { try { rmSync(tmp, { force: true }); } catch {} }
  };
  const move = next => { phase = next; at = Date.now(); if (live) publish(); };
  let pulse;
  pi.on("session_start", () => { live = true; if (!pulse) { pulse = setInterval(() => { publish(); recordTask?.("task_started"); }, 3000); pulse.unref(); } move("idle"); });
  pi.on("agent_start", () => {
    recordTask?.("task_unconfirmed");
    recordTask = taskReceipt(root);
    recordTask("task_started");
    taskEnd = "task_unconfirmed";
    sawAgentEnd = false; goodEnd = false; move("busy");
  });
  pi.on("agent_end", event => {
    sawAgentEnd = true;
    const last = event.messages.findLast(message => message.role === "assistant");
    goodEnd = last?.stopReason === "stop" || last?.stopReason === "length";
    taskEnd = goodEnd ? "task_completed" : last?.stopReason === "error" ? "task_failed" :
      last?.stopReason === "aborted" ? "task_cancelled" : "task_unconfirmed";
  });
  pi.on("agent_settled", () => {
    recordTask?.(taskEnd); recordTask = null;
    if (phase === "busy") move(sawAgentEnd && goodEnd ? "done" : "idle");
  });
  pi.on("session_shutdown", () => {
    recordTask?.(taskEnd); recordTask = null;
    for (const stop of active) stop("disconnected"); active.clear();
    live = false; clearInterval(pulse); pulse = undefined;
    try { rmSync(lease, { force: true }); } catch {}
  });
  const ask = async (ctx, question, signal) => {
    if (!ctx.hasUI || signal?.aborted) return;
    // Call real Pi UI first. A thrown/rejected UI call is not a pending question.
    const pending = ctx.ui.input(question, "", { timeout: dialogTimeout, signal });
    const started = Date.now();
    const stop = watch(root, url, windowKey);
    active.add(stop);
    try {
      const answer = await pending;
      stop(answer !== undefined ? "answered" :
        signal?.aborted ? "cancelled" : Date.now()-started >= dialogTimeout-100 ? "timed_out" : "cancelled");
      return answer;
    } catch (error) {
      stop("disconnected");
      throw error;
    } finally { active.delete(stop); }
  };
  pi.registerCommand("hearth-input", {
    description: "Test a real Pi input dialog without calling a model",
    handler: async (_args, ctx) => {
      await ask(ctx, "Hearth connection check: enter any text (Esc to cancel)");
    },
  });
  pi.registerTool({
    name: "hearth_ask_user", label: "Ask in Pi",
    description: "Wait for the user to answer one necessary question in this Pi session. Use instead of ordinary chat when blocked on information. Never ask for secrets.",
    parameters: Type.Object({ question: Type.String({ minLength: 1, maxLength: 500 }) }),
    executionMode: "sequential",
    async execute(_id, params, signal, _update, ctx) {
      const answer = await ask(ctx, params.question, signal);
      return { content: [{ type: "text", text: answer ?? "No answer: dialog unavailable, cancelled, or timed out." }], details: {} };
    },
  });
}
