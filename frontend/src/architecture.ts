import type { SourceRange } from './analysis'

export type Kind = 'PACKAGE' | 'CLASS' | 'ENTITY' | 'ENDPOINT'
export type Relation = 'CONTAINS' | 'TYPE_USE' | 'INHERITS' | 'CALL' | 'MANAGES' | 'READ' | 'WRITE'

export interface CodeNode {
  id: string
  label: string
  kind: Kind
  packageName: string
  parentId: string | null
  source: SourceRange | null
  detail: string
  cyclic: boolean
  concentrated: boolean
  abstractType: boolean
  httpMethod: string | null
  httpPath: string | null
  table: string | null
}

export interface CodeEdge { id: string; source: string; target: string; relation: Relation; evidence: SourceRange | null }
export interface CodeGraph { nodes: CodeNode[]; edges: CodeEdge[]; cycles: string[][]; lcom: Record<string, number> }
export interface Evidence { label: string; nodeId: string; source: SourceRange }
export interface Metric { id: string; name: string; description: string; value: number | null; contributors: Evidence[] }
export interface Unit { id: string; types: number; ca: number; ce: number; instability: number | null; abstraction: number; distance: number | null }
export interface Snapshot { metrics: Metric[]; units: Unit[] }
export interface Service { id: string; name: string; types: string[]; endpoints: number; entities: number }
export interface Assessment {
  internalRelations: number
  externalRelations: number
  totalRelations: number
  cohesion: number | null
  coupling: number | null
  limitation: string | null
}
export interface Proposal {
  id: string
  title: string
  method: string
  services: Service[]
  assignment: Record<string, string>
  metrics: Snapshot
  score: number | null
  assessment: Assessment
  advantages: string[]
  disadvantages: string[]
  risks: string[]
}
export interface Options { proposals: Proposal[]; recommendedId: string | null; justification: string; rubric: string }
export interface Stage { title: string; task: string; extracted: string[]; switched: string[]; retiring: string | null }
export interface Scenario {
  services: Service[]
  assignment: Record<string, string>
  metrics: { before: Snapshot; after: Snapshot }
  stages: Stage[]
}
export interface Blast { failed: string; waves: string[][]; affected: string[] }
export interface SourceFile { path: string; text: string }
export interface UiAction { kind: 'HIGHLIGHT' | 'ZOOM' | 'REPLAY'; nodeId: string | null }
export interface Citation { source: SourceRange; label: string; excerpt: string }
export interface Defense { index: number; total: number; awaitingAnswer: boolean; question: string }
export interface Reply { text: string; citations: Citation[]; actions: UiAction[]; provider: boolean; truncated: boolean; subject: string | null; defense: Defense | null }
export interface TourStop { title: string; text: string; seconds: number; step: number; nodeId: string | null }
export type CompileStatus = 'QUEUED' | 'RUNNING' | 'COMPILES' | 'DOES_NOT_COMPILE' | 'UNVERIFIED'
export interface Verification { serviceId: string; serviceName: string; status: CompileStatus; detail: string }
export interface ExportStatus { id: string; state: 'QUEUED' | 'BUILDING' | 'READY' | 'FAILED'; message: string; services: Verification[] }

const colors = ['#22d3ee', '#a855f7', '#f472b6', '#a3e635', '#fb923c', '#60a5fa', '#facc15', '#2dd4bf']
export const serviceColor = (id: string) => {
  const order = Number(/^svc-(\d+)-/.exec(id)?.[1])
  return colors[Number.isFinite(order) && order > 0 ? (order - 1) % colors.length : 0]
}

export const kindLabel: Record<Kind, string> = { PACKAGE: 'Package', CLASS: 'Type Java', ENTITY: 'Entité JPA', ENDPOINT: 'Route HTTP' }
export const kindColor: Record<Kind, string> = { PACKAGE: '#a855f7', CLASS: '#22d3ee', ENTITY: '#a3e635', ENDPOINT: '#f472b6' }
export const isType = (node: CodeNode) => node.kind === 'CLASS' || node.kind === 'ENTITY'
export const asNumber = (value: number | null) => value === null ? '—' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(value)
export const postJson = (value: unknown, signal?: AbortSignal): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value), signal,
})
