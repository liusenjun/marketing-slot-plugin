import type { MGNode, MG } from "../types/mg";
import type { SubjectType } from "./types";

export interface SubjectSettings { subjectType: SubjectType }
declare const mg: MG;
const cache = new Map<string, SubjectSettings>();
const key = (page: MGNode, sourceId: string) => `resource-slot-subject-v1:${mg.documentId ?? mg.document.id}:${page.id}:${sourceId}`;
const clone = (value: SubjectSettings): SubjectSettings => ({ subjectType: value.subjectType });
export function subjectType(value: unknown): SubjectType {
  if (value !== "wide" && value !== "tall") throw Error("请选择已学习的主体类型：横展型或纵长型");
  return value;
}
export function readSubjectSettings(page: MGNode, sourceId: string): SubjectSettings {
  return clone(cache.get(key(page, sourceId)) || { subjectType: "wide" });
}
export async function loadSubjectSettings(page: MGNode, sourceId: string): Promise<SubjectSettings> {
  const storageKey = key(page, sourceId);
  if (cache.has(storageKey)) return clone(cache.get(storageKey)!);
  const raw = await mg.clientStorage?.getAsync(storageKey);
  const data = raw && typeof raw === "object" ? raw as Partial<SubjectSettings> : {};
  // r86 saved per-slot bindings here; those references are deliberately ignored.
  const value: SubjectSettings = { subjectType: data.subjectType === "tall" ? "tall" : "wide" };
  // A save may have completed while the storage read was pending.
  if (!cache.has(storageKey)) cache.set(storageKey, value);
  return clone(cache.get(storageKey)!);
}
export async function saveSubjectSettings(page: MGNode, sourceId: string, settings: SubjectSettings): Promise<void> {
  if (!mg.clientStorage) throw Error("当前宿主无法保存主体设置，请升级 MasterGo 后重试");
  const storageKey = key(page, sourceId), value = clone(settings);
  await mg.clientStorage.setAsync(storageKey, value);
  cache.set(storageKey, value);
}
