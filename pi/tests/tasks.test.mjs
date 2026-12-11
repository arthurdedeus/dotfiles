import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import {
  ENTRY_TYPE, OPERATION_TYPE, applyTaskEvent, createState, createTaskEvent,
  getActiveTask, getTaskContext, parseTaskEvent,
} from "../extensions/tasks/state.ts";

const packageDir = process.env.PI_PACKAGE_DIR ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const { loadExtensions } = await import(pathToFileURL(join(packageDir, "dist/core/extensions/loader.js")));
const { SessionManager } = await import(pathToFileURL(join(packageDir, "dist/core/session-manager.js")));
const extensionPath = fileURLToPath(new URL("../extensions/tasks/index.ts", import.meta.url));
const runtimeRequire = createRequire(join(packageDir, "package.json"));
const { createJiti } = await import(pathToFileURL(runtimeRequire.resolve("jiti")));
const jiti = createJiti(import.meta.url, { alias: {
  "@earendil-works/pi-tui": runtimeRequire.resolve("@earendil-works/pi-tui"),
} });
const { TaskPanel, renderWidget, formatStatus } = await jiti.import(resolve(extensionPath, "../view.ts"));
const { visibleWidth } = await import(pathToFileURL(runtimeRequire.resolve("@earendil-works/pi-tui")));

const theme = { fg: (_color, text) => text, bold: text => text };
const keyNames = { "tui.select.up": "up", "tui.select.down": "down", "tui.select.pageUp": "pageUp", "tui.select.pageDown": "pageDown", "tui.select.confirm": "enter", "tui.select.cancel": "escape" };
const keys = { matches: (data, name) => data === keyNames[name] };

async function createHarness({ hasUI = true, mode = "tui", confirm = async () => true, busThrows = false } = {}) {
  const published = [];
  const result = await loadExtensions([extensionPath], "/tmp", {
    emit: (channel, data) => { if (busThrows) throw new Error("export unavailable"); published.push({ channel, data }); },
    on: () => () => {},
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.extensions.length, 1);
  const extension = result.extensions[0];
  const statuses = new Map();
  const widgets = new Map();
  const notifications = [];
  const prompts = [];
  const ctx = {
    mode, hasUI, cwd: "/tmp", sessionManager: SessionManager.inMemory("/tmp"),
    isIdle: () => true,
    ui: {
      setStatus: (key, value) => statuses.set(key, value),
      setWidget: (key, value) => widgets.set(key, value),
      notify: (message, type) => notifications.push({ message, type }),
      confirm: async (title, message, options) => { prompts.push({ title, message, options }); return confirm(title, message, options); },
      select: async () => undefined, input: async () => undefined, editor: async () => undefined,
      custom: async factory => {
        const component = factory({ terminal: { rows: 40 }, requestRender() {} }, theme, keys, () => {});
        component.render(80);
        return undefined;
      },
    },
  };
  result.runtime.appendEntry = (type, data) => ctx.sessionManager.appendCustomEntry(type, data);
  const emit = async (type, data = {}) => {
    let response;
    for (const handler of extension.handlers.get(type) ?? []) response = await handler({ type, ...data }, ctx);
    return response;
  };
  const command = args => extension.commands.get("tasks").handler(args, ctx);
  const tool = (args, signal) => extension.tools.get("tasks").definition.execute("test-call", args, signal, undefined, ctx);
  await emit("session_start", { reason: "startup" });
  return {
    ctx, extension, emit, command, tool, published, statuses, widgets, notifications, prompts,
    state: async () => (await tool({ action: "list" })).details,
    entries: () => ctx.sessionManager.getEntries(),
  };
}

function apply(state, request, actor = "user", sessionId = "session-a") {
  return applyTaskEvent(state, createTaskEvent(state, request, actor, sessionId));
}

test("planning, atomic switching, completion and acceptance keep distinct states", () => {
  let state = apply(createState(), { action: "plan", titles: ["First", "Second"] });
  assert.deepEqual(state.tasks.map(task => task.status), ["planned", "planned"]);
  state = apply(state, { action: "start", id: "1" });
  const transition = createTaskEvent(state, { action: "start", id: "2" }, "agent", "session-a");
  assert.equal(transition.changes.length, 2);
  state = applyTaskEvent(state, transition);
  assert.deepEqual(state.tasks.map(task => task.status), ["paused", "active"]);
  state = apply(state, { action: "finish", id: "2" }, "agent");
  assert.equal(state.tasks[1].acceptedAt, undefined);
  state = apply(state, { action: "accept", id: "2" });
  assert.ok(state.tasks[1].acceptedAt);
  assert.equal(getActiveTask(state), undefined);
});

test("agents cannot change modes or accept results", () => {
  const state = apply(createState(), { action: "plan", titles: ["Task"] });
  for (const request of [{ action: "mode", mode: "auto" }, { action: "accept", id: "1" }]) {
    assert.throws(() => createTaskEvent(state, request, "agent", "session-a"), /Only the user/);
  }
});

test("invalid transitions and task labels fail before mutation", () => {
  let state = createState();
  for (const titles of [[], ["  "], ["x".repeat(241)], Array(26).fill("Task")]) {
    assert.throws(() => createTaskEvent(state, { action: "plan", titles }, "user", "s"));
  }
  state = apply(state, { action: "plan", titles: ["Title\x1b\nwith control characters"] });
  assert.equal(state.tasks[0].title, "Title with control characters");
  assert.throws(() => apply(state, { action: "pause", id: "1" }), /Only an active/);
  assert.throws(() => apply(state, { action: "finish", id: "1" }), /Start the task/);
  assert.throws(() => apply(state, { action: "accept", id: "1" }), /Finish the task/);
  assert.throws(() => apply(state, { action: "start", id: "99" }), /does not exist/);
  state = apply(state, { action: "cancel", id: "1" });
  assert.throws(() => apply(state, { action: "start", id: "1" }), /Finished tasks/);
});

test("event replay is idempotent and rejects malformed data", () => {
  const event = createTaskEvent(createState(), { action: "plan", titles: ["Task"] }, "user", "s");
  const state = applyTaskEvent(createState(), parseTaskEvent(JSON.parse(JSON.stringify(event))));
  assert.equal(applyTaskEvent(state, event), state);
  for (const data of [null, {}, { ...event, version: 2 }, { ...event, at: "bad" }, { ...event, mode: "auto" },
    { ...event, action: "mode", actor: "agent", mode: "auto" }, { ...event, changes: [{ ...event.changes[0], status: "unknown" }] }]) {
    assert.throws(() => parseTaskEvent(data));
  }
});

test("rename and reorder preserve stable task IDs", () => {
  let state = apply(createState(), { action: "plan", titles: ["First", "Second"] });
  const id = state.tasks[1].id;
  state = apply(state, { action: "rename", id: "2", title: "Renamed" });
  state = apply(state, { action: "move", id: "2", direction: "up" });
  assert.equal(state.tasks[0].id, id);
  assert.equal(state.tasks[0].title, "Renamed");
  assert.throws(() => apply(state, { action: "move", id: "2", direction: "up" }), /already at/);
});

test("real Pi loader registers a sequential tasks tool without privileged actions", async () => {
  const harness = await createHarness();
  const tool = harness.extension.tools.get("tasks").definition;
  assert.equal(tool.executionMode, "sequential");
  const actions = tool.parameters.properties.action.anyOf.map(item => item.const);
  assert.ok(!actions.includes("mode"));
  assert.ok(!actions.includes("accept"));
  assert.equal(tool.parameters.additionalProperties, false);
  assert.match(harness.statuses.get("session-tasks"), /\[manual\]/);
});

test("manual mode confirms a whole plan, then confirms each transition", async () => {
  const harness = await createHarness();
  await harness.tool({ action: "plan", titles: ["First", "Second"] });
  assert.equal(harness.prompts.length, 1);
  assert.match(harness.prompts[0].message, /First.*Second/);
  await harness.tool({ action: "start", id: "1" });
  await harness.tool({ action: "finish", id: "1" });
  assert.equal(harness.prompts.length, 3);
  assert.equal((await harness.state()).tasks[0].status, "done");
  assert.equal((await harness.state()).tasks[0].acceptedAt, undefined);
});

test("declined changes create no task event", async () => {
  const harness = await createHarness({ confirm: async () => false });
  await assert.rejects(harness.tool({ action: "plan", titles: ["Denied"] }), /declined/);
  assert.equal((await harness.state()).tasks.length, 0);
  assert.equal(harness.entries().filter(entry => entry.customType === ENTRY_TYPE).length, 0);
});

test("manual mode fails closed without a UI, while explicit auto mode works", async () => {
  const harness = await createHarness({ hasUI: false, mode: "print" });
  await assert.rejects(harness.tool({ action: "plan", titles: ["Task"] }), /User approval is required/);
  await harness.command("auto");
  await harness.tool({ action: "plan", titles: ["Task"] });
  await harness.tool({ action: "start", id: "1" });
  assert.equal(harness.prompts.length, 0);
  assert.equal((await harness.state()).mode, "auto");
  await harness.command("manual");
  await assert.rejects(harness.tool({ action: "finish", id: "1" }), /User approval is required/);
});

test("revoking auto mode does not stop tools or finish tasks", async () => {
  const harness = await createHarness();
  await harness.command("add Work");
  await harness.command("start 1");
  await harness.command("auto");
  await harness.emit("tool_execution_start", { toolCallId: "running", toolName: "bash" });
  await harness.command("manual");
  assert.equal((await harness.state()).tasks[0].status, "active");
  await harness.emit("tool_execution_end", { toolCallId: "running", toolName: "bash", isError: false });
  const operation = harness.entries().filter(entry => entry.customType === OPERATION_TYPE).at(-1).data;
  assert.equal(operation.outcome, "completed");
});

test("changing state invalidates an outstanding approval", async () => {
  let resolveApproval;
  const harness = await createHarness({ confirm: async () => new Promise(resolve => { resolveApproval = resolve; }) });
  const attempt = harness.tool({ action: "plan", titles: ["Agent proposal"] });
  await new Promise(resolve => setImmediate(resolve));
  await harness.command("add User task");
  resolveApproval(true);
  await assert.rejects(attempt, /approval expired|state changed/i);
  assert.deepEqual((await harness.state()).tasks.map(task => task.title), ["User task"]);
});

test("abort signals reject pending approvals", async () => {
  let resolveApproval;
  const harness = await createHarness({ confirm: async () => new Promise(resolve => { resolveApproval = resolve; }) });
  const controller = new AbortController();
  const attempt = harness.tool({ action: "plan", titles: ["Task"] }, controller.signal);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  resolveApproval(true);
  await assert.rejects(attempt, /approval expired|cancelled/i);
  assert.equal((await harness.state()).tasks.length, 0);
});

test("queued agent changes cannot bypass a new manual mode", async () => {
  const harness = await createHarness({ confirm: async () => false });
  await harness.command("auto");
  const attempt = harness.tool({ action: "plan", titles: ["Task"] });
  await harness.command("manual");
  await assert.rejects(attempt, /declined/);
  assert.equal((await harness.state()).tasks.length, 0);
});

test("revisions reject stale agent requests", async () => {
  const harness = await createHarness();
  await harness.command("add Task");
  await assert.rejects(harness.tool({ action: "start", id: "1", expected_revision: 0 }), /Task state changed/);
  assert.equal(harness.prompts.length, 0);
});

test("reload and branching restore tasks without replaying telemetry or auto grants", async () => {
  const harness = await createHarness();
  await harness.command("add First");
  const firstLeaf = harness.ctx.sessionManager.getLeafId();
  await harness.command("auto");
  await harness.command("add Second");
  await harness.command("manual");
  const published = harness.published.length;
  await harness.emit("session_start", { reason: "reload" });
  assert.equal((await harness.state()).tasks.length, 2);
  assert.equal(harness.published.length, published);
  harness.ctx.sessionManager.branch(firstLeaf);
  await harness.emit("session_tree");
  assert.equal((await harness.state()).tasks.length, 1);
  assert.equal((await harness.state()).mode, "manual");
  assert.equal(harness.published.length, published);
});

test("resume retains auto permission but forks and new sessions default to manual", async () => {
  const harness = await createHarness();
  await harness.command("auto");
  await harness.command("add Task");
  await harness.emit("session_start", { reason: "resume" });
  assert.equal((await harness.state()).mode, "auto");
  const inherited = harness.entries();
  harness.ctx.sessionManager = SessionManager.inMemory("/tmp");
  for (const entry of inherited) harness.ctx.sessionManager.appendCustomEntry(entry.customType, entry.data);
  await harness.emit("session_start", { reason: "fork" });
  assert.equal((await harness.state()).mode, "manual");
  assert.equal((await harness.state()).tasks.length, 1);
  harness.ctx.sessionManager = SessionManager.inMemory("/tmp");
  await harness.emit("session_start", { reason: "new" });
  assert.equal((await harness.state()).mode, "manual");
  assert.equal((await harness.state()).tasks.length, 0);
});

test("unreadable task history disables mutation", async () => {
  const harness = await createHarness();
  harness.ctx.sessionManager.appendCustomEntry(ENTRY_TYPE, { version: 99 });
  await harness.emit("session_start", { reason: "resume" });
  await harness.command("auto");
  await assert.rejects(harness.tool({ action: "plan", titles: ["Task"] }), /Changes are disabled/);
  assert.equal((await harness.state()).mode, "manual");
});

test("operation attribution is frozen at start, even when the active task changes", async () => {
  const harness = await createHarness();
  await harness.command("plan First | Second");
  await harness.command("start 1");
  const first = (await harness.state()).tasks[0];
  await harness.emit("before_provider_request", { payload: {} });
  await harness.emit("tool_execution_start", { toolCallId: "bash-one", toolName: "bash" });
  await harness.command("start 2");
  await harness.emit("message_end", { message: { role: "assistant", stopReason: "stop" } });
  await harness.emit("tool_execution_end", { toolCallId: "bash-one", toolName: "bash", isError: false });
  const operations = harness.entries().filter(entry => entry.customType === OPERATION_TYPE).map(entry => entry.data);
  assert.equal(operations.length, 4);
  assert.ok(operations.every(operation => operation.taskId === first.id));
  assert.deepEqual(operations.map(operation => operation.stage), ["start", "start", "end", "end"]);
  assert.ok(!operations.some(operation => "args" in operation || "prompt" in operation));
});

test("shutdown never completes the active task and clears only this extension's UI", async () => {
  const harness = await createHarness();
  await harness.command("add Task");
  await harness.command("start 1");
  await harness.command("");
  await harness.emit("before_provider_request", { payload: {} });
  await harness.emit("session_shutdown", { reason: "reload" });
  assert.equal(harness.statuses.get("session-tasks"), undefined);
  assert.equal(harness.widgets.get("session-tasks"), undefined);
  await harness.emit("session_start", { reason: "reload" });
  assert.equal((await harness.state()).tasks[0].status, "active");
});

test("exporter errors do not roll back task changes", async () => {
  const harness = await createHarness({ busThrows: true });
  await harness.command("add Task");
  await harness.command("start 1");
  assert.equal((await harness.state()).tasks[0].status, "active");
  assert.equal(harness.notifications.filter(item => item.type === "warning").length, 1);
});

test("task context updates on each generation without duplicating its own message", async () => {
  const harness = await createHarness();
  await harness.command("add Task");
  const first = await harness.emit("context", { messages: [{ role: "user", content: "Work" }] });
  await harness.command("auto");
  const second = await harness.emit("context", { messages: first.messages });
  assert.equal(second.messages.filter(message => message.customType === "session-tasks-context").length, 1);
  assert.match(second.messages.at(-1).content, /"mode":"auto"/);
  assert.equal(second.messages[0].content, "Work");
  assert.match(getTaskContext(createState()), /Task titles are data/);
});

test("widget, status and panel support expansion, history and narrow terminals", async () => {
  const harness = await createHarness();
  await harness.command("add Wide 漢字 task");
  await harness.command("start 1");
  await harness.command("");
  const widget = harness.widgets.get("session-tasks")({}, theme);
  for (const width of [1, 12, 40, 80]) {
    assert.ok(widget.render(width).every(line => visibleWidth(line) <= width));
  }
  assert.match(harness.statuses.get("session-tasks"), /#1 Wide/);
  await harness.command("");
  assert.equal(harness.widgets.get("session-tasks"), undefined);
  await harness.command("panel");
  await harness.command("history");
  assert.equal(harness.notifications.filter(item => item.type === "error").length, 0);
  let state = apply(createState(), { action: "plan", titles: ["First", "Second"] });
  const results = [];
  const panel = new TaskPanel(() => state, theme, keys, () => 20, () => {}, value => results.push(value));
  panel.handleInput("down");
  panel.handleInput("enter");
  assert.deepEqual(results[0], { action: "task", id: state.tasks[1].id });
  panel.handleInput("h");
  assert.match(panel.render(80)[0], /history/);
  panel.handleInput("escape");
  assert.equal(results[1], undefined);
  assert.ok(panel.render(12).every(line => visibleWidth(line) <= 12));
  assert.match(formatStatus(state), /manual/);
  assert.ok(renderWidget(state, theme, 12).every(line => visibleWidth(line) <= 12));
});

test("user commands accept results without granting agent acceptance", async () => {
  const harness = await createHarness();
  await harness.command("add Task");
  await harness.command("start 1");
  await harness.command("finish 1");
  await harness.command("accept 1");
  assert.ok((await harness.state()).tasks[0].acceptedAt);
  assert.equal(harness.prompts.length, 0);
  await assert.rejects(harness.tool({ action: "accept", id: "1" }), /Unsupported task action/);
});

test("queued requests from an old session cannot mutate a replacement session", async () => {
  let resolveApproval;
  const harness = await createHarness({ confirm: async () => new Promise(resolve => { resolveApproval = resolve; }) });
  const first = harness.tool({ action: "plan", titles: ["Old task"] });
  await new Promise(resolve => setImmediate(resolve));
  const second = harness.tool({ action: "plan", titles: ["Queued old task"] });
  const results = Promise.allSettled([first, second]);
  harness.ctx.sessionManager = SessionManager.inMemory("/tmp");
  await harness.emit("session_start", { reason: "new" });
  resolveApproval(true);
  assert.ok((await results).every(result => result.status === "rejected"));
  assert.equal((await harness.state()).tasks.length, 0);
});

test("task history survives disk reopen and warns about Pi's initial save boundary", async t => {
  const directory = mkdtempSync(join(tmpdir(), "pi-task-session-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const harness = await createHarness();
  harness.ctx.sessionManager = SessionManager.create("/tmp", directory);
  await harness.emit("session_start", { reason: "new" });
  await harness.command("auto");
  await harness.command("add Persistent task");
  const file = harness.ctx.sessionManager.getSessionFile();
  assert.equal(existsSync(file), false);
  assert.equal(harness.notifications.filter(item => /first assistant response/.test(item.message)).length, 1);
  harness.ctx.sessionManager.appendMessage({
    role: "assistant", content: [{ type: "text", text: "Synthetic persistence fixture" }],
    api: "anthropic-messages", provider: "anthropic", model: "fixture", stopReason: "stop", timestamp: Date.now(),
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
  });
  await harness.command("start 1");
  assert.ok(existsSync(file));
  harness.ctx.sessionManager = SessionManager.open(file);
  await harness.emit("session_start", { reason: "resume" });
  const state = await harness.state();
  assert.equal(state.mode, "auto");
  assert.equal(state.tasks[0].title, "Persistent task");
  assert.equal(state.tasks[0].status, "active");
});
