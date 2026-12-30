import { useMemo, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import type { CodeEdge, CodeGraph, CodeNode, Scenario } from './architecture'
import { serviceColor } from './architecture'

interface Props {
  graph: CodeGraph
  scenario: Scenario
  extracted?: string[]
  onSelect: (node: CodeNode) => void
}

export default function CallFlows({ graph, scenario, extracted, onSelect }: Props) {
  const [active, setActive] = useState('')
  const reduced = useReducedMotion()
  const names = new Map(scenario.services.map(service => [service.id, service.name]))
  names.set('monolithe', 'Monolithe')
  const types = useMemo(() => new Map(graph.nodes.map(node => [node.id, node])), [graph])
  const routes = useMemo(() => {
    const service = (id: string) => {
      const unit = scenario.assignment[id]
      return unit && extracted && !extracted.includes(unit) ? 'monolithe' : unit
    }
    const pairs = new Map<string, { from: string; to: string; sites: CodeEdge[] }>()
    for (const edge of graph.edges) {
      if (edge.relation !== 'CALL') continue
      const from = service(edge.source), to = service(edge.target)
      if (!from || !to || from === to) continue
      const key = from + '/' + to
      if (!pairs.has(key)) pairs.set(key, { from, to, sites: [] })
      pairs.get(key)!.sites.push(edge)
    }
    return [...pairs.entries()].sort((a, b) => b[1].sites.length - a[1].sites.length || a[0].localeCompare(b[0]))
  }, [graph, scenario, extracted])
  const selected = routes.find(([id]) => id === active)?.[1]
  const count = routes.reduce((sum, [, route]) => sum + route.sites.length, 0)
  return <section className="call-flows" aria-label="Appels interservices observés">
    <div className="flow-strip">
      <strong>{count === 0 ? 'Aucun appel traversant résolu' : count + (count === 1 ? ' site d’appel' : ' sites d’appel')}</strong>
      {routes.map(([id, route]) => <button key={id} aria-expanded={id === active}
        onClick={() => setActive(id === active ? '' : id)}>
        <span style={{ color: serviceColor(route.from) }}>{names.get(route.from)}</span>
        <svg width="42" height="16" viewBox="0 0 42 16" aria-hidden="true">
          <path d="M2 8 H39 M34 3 L39 8 L34 13" fill="none" stroke="#8bb2ca" strokeWidth="1.5" />
          {!reduced && <circle r="2.5" fill="#d4fbff" className="edge-particle">
            <animateMotion dur="1.8s" repeatCount="indefinite" path="M2 8 H37" /></circle>}
        </svg>
        <span style={{ color: serviceColor(route.to) }}>{names.get(route.to)}</span>
        <b>{route.sites.length}</b>
      </button>)}
    </div>
    {selected && <div className="flow-evidence">
      <p>Appels Java à adapter au réseau. La fréquence d’exécution reste inconnue.</p>
      {selected.sites.map(site => <button key={site.id} onClick={() => onSelect({...types.get(site.source)!, source: site.evidence})}>
        {types.get(site.source)?.label} → {types.get(site.target)?.label}
        {site.evidence && <code title={site.evidence.file}>{site.evidence.file.split('/').pop()} · L{site.evidence.startLine}</code>}
      </button>)}
    </div>}
  </section>
}
