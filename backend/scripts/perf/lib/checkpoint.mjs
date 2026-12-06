import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { REPORT_DIR } from "./config.mjs";

export function checkpointPath(runId) {
  return join(REPORT_DIR, `${runId}.checkpoint.json`);
}

export function loadCheckpoint(runId) {
  mkdirSync(REPORT_DIR, { recursive: true });
  const path = checkpointPath(runId);
  if (!existsSync(path)) {
    return { runId, completed: {}, results: {}, updatedAt: null };
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

export function saveCheckpoint(state) {
  mkdirSync(REPORT_DIR, { recursive: true });
  state.updatedAt = new Date().toISOString();
  writeFileSync(checkpointPath(state.runId), JSON.stringify(state, null, 2));
}

export function markComplete(state, phase, result) {
  state.completed[phase] = true;
  state.results[phase] = result;
  saveCheckpoint(state);
  return state;
}

export function isComplete(state, phase) {
  return Boolean(state.completed?.[phase]);
}

export function writeRaw(runId, name, data) {
  mkdirSync(REPORT_DIR, { recursive: true });
  const path = join(REPORT_DIR, `${runId}-${name}.json`);
  writeFileSync(path, JSON.stringify(data, null, 2));
  return path;
}
