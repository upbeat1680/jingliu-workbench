import { invoke, isTauri } from "@tauri-apps/api/core";
import { maxBytes, parseDocument, serializeDocument, type DocumentProject } from "../core/project.ts";
import { check, ProjectError } from "../core/model.ts";

export type SaveResult = "saved" | "cancelled" | "exported";

function chooseImport(): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".sflow,.json";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function readImport(file: File) {
  check(/\.(sflow|json)$/i.test(file.name), "format");
  check(file.size <= maxBytes, "size");
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ProjectError("encoding");
  }
}

export async function openProject(): Promise<DocumentProject | null> {
  if (isTauri()) {
    const data = await invoke<string | null>("open_project");
    return data === null ? null : parseDocument(data);
  }
  const file = await chooseImport();
  return file ? parseDocument(await readImport(file)) : null;
}

export async function saveProject(project: DocumentProject): Promise<SaveResult> {
  const data = serializeDocument(project);
  if (isTauri()) return await invoke<boolean>("save_project", { data }) ? "saved" : "cancelled";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.download = "ScriptureFlow.sflow";
  try { link.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(link.href), 60_000); }
  return "exported";
}
