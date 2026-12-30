import type { Design } from './design'
import { billable } from './geometry'
export type Journey = 'buy' | 'live'
export type Version = { id: string; title: string; time: number; plan: Design }
export type Entry = {
  id: string
  group: string
  stage: Journey
  title: string
  updated: number
  plan: Design
  versions: Version[]
  archived?: boolean
}
export type Library = Record<string, Entry>
const url = new URL(location.href)
if (url.searchParams.has('welcome')) {
  url.searchParams.delete('welcome')
  url.searchParams.set('workspace', crypto.randomUUID())
  history.replaceState(null, '', url)
}
const workspace = url.searchParams.get('workspace')
export const spaceKey =
  workspace && /^[0-9a-f-]{36}$/.test(workspace) ? 'qj.trial.' + workspace + '.' : 'qj.'
export const read = <T>(key: string, def: T): T => {
  try {
    return JSON.parse(localStorage.getItem(spaceKey + key) || 'null') ?? def
  } catch {
    return def
  }
}
export const persist = (k: string, v: unknown) => localStorage.setItem(spaceKey + k, JSON.stringify(v))
export function createEntry(plan: Design, stage: Journey, group?: string, title?: string): Entry {
  const id = crypto.randomUUID()
  return {
    id,
    group: group || id,
    stage,
    title: title || (stage === 'live' ? '实景还原' : '初始方案'),
    updated: Date.now(),
    plan,
    versions: [],
  }
}
export function getLibrary(): Library {
  const shelf = read<Library | null>('library', null)
  if (shelf) return shelf
  const previous = read<Record<string, Design>>('plans', {})
  const result: Library = {}
  for (const stage of ['buy', 'live'] as const) {
    if (previous[stage]?.rooms?.length) {
      const entry = createEntry(previous[stage], stage)
      result[entry.id] = entry
    }
  }
  return result
}
export function checkpoint(e: Entry, title: string) {
  return {
    ...e,
    updated: Date.now(),
    versions: [{ id: crypto.randomUUID(), time: Date.now(), title, plan: e.plan }, ...e.versions].slice(
      0,
      12,
    ),
  }
}
export function area(plan: Design) {
  return plan.rooms.reduce((a, r) => a + (billable(plan, r.name) ? r.w * r.d : 0), 0)
}
export const date = (value: number) =>
  new Date(value).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const count = (p: Design) => p.rooms.filter((r) => billable(p, r.name)).length
