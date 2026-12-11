import type { KeybindingsManager, Theme } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import type { Task, TaskState } from "./state.ts";
import { getActiveTask } from "./state.ts";

export type PanelAction = { action: "task"; id: string } | { action: "add" | "plan" } | undefined;

const symbols = { planned: "○", active: "▶", paused: "Ⅱ", done: "✓", cancelled: "×" };
const colors = { planned: "muted", active: "accent", paused: "warning", done: "success", cancelled: "dim" } as const;

export function formatTask(task: Task): string {
  return `${symbols[task.status]} #${task.number} ${task.title}${task.acceptedAt ? " [accepted]" : ""}`;
}

export function formatStatus(state: TaskState): string {
  const active = getActiveTask(state);
  const pending = state.tasks.filter(task => task.status === "planned" || task.status === "paused").length;
  const title = active ? `#${active.number} ${truncateToWidth(active.title, 42)}` : "no active task";
  return `Tasks [${state.mode}] · ${title}${pending ? ` · ${pending} queued` : ""} · /tasks`;
}

export function renderWidget(state: TaskState, theme: Theme, width: number): string[] {
  const completed = state.tasks.filter(task => task.status === "done" || task.status === "cancelled").slice(-2);
  const active = getActiveTask(state);
  const pending = state.tasks.filter(task => task.status === "planned" || task.status === "paused");
  const tasks = [...completed, ...(active ? [active] : []), ...pending];
  const lines = [theme.fg("accent", `Tasks [${state.mode}]`)];
  if (!tasks.length) lines.push(theme.fg("dim", "No tasks. Use /tasks add <title> or ask the agent to propose a plan."));
  for (const task of tasks.slice(0, 8)) lines.push(theme.fg(colors[task.status], formatTask(task)));
  if (tasks.length > 8) lines.push(theme.fg("dim", `… ${tasks.length - 8} more tasks`));
  lines.push(theme.fg("dim", "/tasks panel: manage · /tasks history: history · /tasks: collapse"));
  return lines.map(line => truncateToWidth(line, width));
}

export class TaskPanel {
  private selected = 0;
  private history: boolean;

  constructor(
    private getState: () => TaskState,
    private theme: Theme,
    private keys: KeybindingsManager,
    private getRows: () => number,
    private requestRender: () => void,
    private done: (result: PanelAction) => void,
    history = false,
  ) {
    this.history = history;
    if (history) this.selected = Math.max(0, this.getState().history.length - 1);
    else this.selected = Math.max(0, this.getState().tasks.findIndex(task => task.status === "active"));
  }

  handleInput(data: string): void {
    const count = this.history ? this.getState().history.length : this.getState().tasks.length;
    if (this.keys.matches(data, "tui.select.cancel")) return this.done(undefined);
    if (this.keys.matches(data, "tui.select.up")) this.selected = Math.max(0, this.selected - 1);
    else if (this.keys.matches(data, "tui.select.down")) this.selected = Math.min(Math.max(0, count - 1), this.selected + 1);
    else if (this.keys.matches(data, "tui.select.pageUp")) this.selected = Math.max(0, this.selected - 8);
    else if (this.keys.matches(data, "tui.select.pageDown")) this.selected = Math.min(Math.max(0, count - 1), this.selected + 8);
    else if (matchesKey(data, "h")) {
      this.history = !this.history;
      this.selected = this.history ? Math.max(0, this.getState().history.length - 1) : 0;
    } else if (matchesKey(data, "a")) return this.done({ action: "add" });
    else if (matchesKey(data, "p")) return this.done({ action: "plan" });
    else if (!this.history && this.keys.matches(data, "tui.select.confirm")) {
      const task = this.getState().tasks[this.selected];
      if (task) return this.done({ action: "task", id: task.id });
    }
    this.requestRender();
  }

  render(width: number): string[] {
    const state = this.getState();
    const rows = this.history
      ? state.history.map(event => `${event.at.slice(0, 16).replace("T", " ")} · ${event.actor} · ${event.label}`)
      : state.tasks.map(formatTask);
    this.selected = Math.min(this.selected, Math.max(0, rows.length - 1));
    const capacity = Math.max(1, Math.min(16, this.getRows() - 9));
    const from = Math.max(0, this.selected - capacity + 1);
    const lines = [
      this.theme.fg("accent", this.theme.bold(` Tasks ${this.history ? "history " : ""}[${state.mode}]`)),
      this.theme.fg("borderMuted", "─".repeat(Math.max(0, width))),
    ];
    if (!rows.length) lines.push(this.theme.fg("dim", " No tasks yet. Press a to add one or p to plan."));
    for (let index = from; index < Math.min(rows.length, from + capacity); index++) {
      const line = `${index === this.selected ? "›" : " "} ${rows[index]}`;
      lines.push(this.theme.fg(index === this.selected ? "accent" : "text", line));
    }
    if (rows.length) lines.push(this.theme.fg("dim", ` ${this.selected + 1}/${rows.length}`));
    lines.push(this.theme.fg("dim", " ↑↓ navigate · Enter manage · a add · p plan · h history · Esc close"));
    return lines.map(line => truncateToWidth(line, width));
  }

  invalidate(): void {}
}
