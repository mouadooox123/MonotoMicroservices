import type { CodeEdge, CodeGraph, Relation, Scenario } from './architecture'

export const relationLabels: Record<Exclude<Relation, 'CONTAINS'>, { label: string; verb: string; explanation: string }> = {
  CALL: { label: 'Appels de méthodes', verb: 'appelle', explanation: 'Un emplacement du code appelle une méthode de l’autre type. Le nombre d’exécutions et la latence restent inconnus.' },
  TYPE_USE: { label: 'Références de types', verb: 'utilise le type', explanation: 'Le code mentionne ce type, par exemple pour un champ, un paramètre ou une valeur de retour. Cette référence ne prouve pas un appel réseau.' },
  INHERITS: { label: 'Héritage et interfaces', verb: 'hérite de / implémente', explanation: 'Le type source étend une classe ou implémente une interface cible.' },
  MANAGES: { label: 'Repositories et entités', verb: 'gère les données de', explanation: 'Le repository est associé à cette entité dans les sources analysées.' },
  READ: { label: 'Lectures de données', verb: 'lit', explanation: 'Une opération de lecture vers cette entité est identifiée dans les usages du repository.' },
  WRITE: { label: 'Écritures de données', verb: 'modifie', explanation: 'Une opération d’écriture vers cette entité est identifiée dans les usages du repository. Vérifiez les transactions et le propriétaire des données.' },
}
export type ReadableRelation = keyof typeof relationLabels
export interface RelationPair {
  key: string
  from: string
  to: string
  forward: CodeEdge[]
  backward: CodeEdge[]
}

/** Walks through resolved calls from controllers, solely to order the explanation. */
function entryDepths(graph: CodeGraph): Map<string, number> {
  const depth = new Map<string, number>()
  const next = new Map<string, Set<string>>()
  for (const edge of graph.edges) {
    if (edge.relation !== 'CALL') continue
    if (!next.has(edge.source)) next.set(edge.source, new Set())
    next.get(edge.source)!.add(edge.target)
  }
  const queue: string[] = []
  for (const node of graph.nodes) if (node.kind === 'ENDPOINT' && node.parentId && !depth.has(node.parentId)) {
    depth.set(node.parentId, 0)
    queue.push(node.parentId)
  }
  for (let i = 0; i < queue.length; i++) for (const id of next.get(queue[i]) ?? []) {
    if (!depth.has(id)) { depth.set(id, depth.get(queue[i])! + 1); queue.push(id) }
  }
  return depth
}

export function relationPairs(graph: CodeGraph, kind: ReadableRelation, scenario: Scenario | null, split: boolean,
  extracted?: string[], focus?: string | null): RelationPair[] {
  const lookup = new Map(graph.nodes.map(node => [node.id, node]))
  const depth = entryDepths(graph)
  const service = (id: string) => {
    const unit = scenario?.assignment[id]
    return unit && extracted && !extracted.includes(unit) ? 'monolithe' : unit
  }
  const unit = (id: string) => split ? service(id) : id
  const directed = new Map<string, RelationPair>()
  for (const edge of graph.edges) {
    if (edge.relation !== kind || !lookup.has(edge.source) || !lookup.has(edge.target)) continue
    const from = unit(edge.source), to = unit(edge.target)
    if (!from || !to || from === to) continue
    if (focus) {
      const selected = lookup.get(focus)
      const matches = (id: string) => selected?.kind === 'PACKAGE'
        ? lookup.get(id)?.packageName === selected.packageName : id === focus || lookup.get(id)?.parentId === focus
      if (!matches(edge.source) && !matches(edge.target)) continue
    }
    const key = JSON.stringify([from, to])
    if (!directed.has(key)) directed.set(key, { key, from, to, forward: [], backward: [] })
    directed.get(key)!.forward.push(edge)
  }
  const groupDepth = (id: string) => {
    if (!split) return depth.get(id) ?? Infinity
    const members = scenario?.services.find(s => s.id === id)?.types ?? []
    return Math.min(Infinity, ...members.map(member => depth.get(member) ?? Infinity))
  }
  const result: RelationPair[] = []
  const consumed = new Set<string>()
  for (const pair of directed.values()) {
    if (consumed.has(pair.key)) continue
    const reverse = directed.get(JSON.stringify([pair.to, pair.from]))
    consumed.add(pair.key)
    if (!reverse) { result.push(pair); continue }
    consumed.add(reverse.key)
    // Prefer the direction closest to an observed HTTP entry, with a stable fallback.
    const a = groupDepth(pair.from), b = groupDepth(pair.to)
    const first = a < b || (a === b && pair.from < pair.to) ? pair : reverse
    const second = first === pair ? reverse : pair
    result.push({ ...first, backward: second.forward })
  }
  const label = (id: string) => split ? scenario?.services.find(s => s.id === id)?.name ?? id : lookup.get(id)?.label ?? id
  return result.sort((a, b) => Number(b.backward.length > 0) - Number(a.backward.length > 0)
    || (groupDepth(a.from) === groupDepth(b.from) ? 0 : groupDepth(a.from) < groupDepth(b.from) ? -1 : 1)
    || label(a.from).localeCompare(label(b.from), 'fr') || label(a.to).localeCompare(label(b.to), 'fr'))
}
