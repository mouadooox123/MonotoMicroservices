import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Background, BaseEdge, Controls, getBezierPath, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react'
import type { EdgeProps, Node as FlowNode, NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { motion, useInView, useReducedMotion } from 'motion/react'
import { ArrowRight, Boxes, Braces, Database, Layers3, Maximize, Minimize, RotateCcw, Route, TriangleAlert } from 'lucide-react'
import CallFlows from './CallFlows'
import RelationReader from './RelationReader'
import { relationLabels } from './relation-model'
import type { CodeGraph, CodeNode, Scenario, Kind } from './architecture'
import { kindColor, kindLabel, serviceColor } from './architecture'
import type { LayoutResult } from './workers/graph-layout'

interface Props {
  analysisId?: string
  graph: CodeGraph; scenario: Scenario | null; split: boolean; replay: number
  focus: string | null; focusTick: number; onSelect: (node: CodeNode) => void
  onMove: (id: string, group: string) => void; failed: string[]; extracted?: string[]
}
const icons = { PACKAGE: Boxes, CLASS: Braces, ENTITY: Database, ENDPOINT: Route }
type Tile = FlowNode<{ label: string; description: string; kind: Kind; color: string; alert: boolean; faded: boolean; selected: boolean; layer: number; count?: number }>
function TileNode({ data }: NodeProps<Tile>) {
  const Icon = icons[data.kind]
  const reduced = useReducedMotion()
  return <motion.div initial={reduced ? false : { opacity: 0, scale: 0.85 }} animate={{ opacity: data.faded ? 0.38 : 1, scale: 1 }}
    transition={{ duration: reduced ? 0 : 0.25, delay: reduced ? 0 : data.layer * 0.12 }}
    className={'graph-tile' + (data.alert ? ' alert-tile' : '') + (data.selected ? ' chosen-tile' : '')}
    style={{ borderLeftColor: data.color }}>
    <Handle type="target" position={Position.Left} /><span className="node-icon" style={{ color: data.color }}><Icon size={16} /></span>
    <span className="node-copy"><strong title={data.label}>{data.label}</strong><small>{data.description}</small></span>
    {data.alert && <TriangleAlert className="node-warning" size={14} color="#fb7185" />}
    {data.count !== undefined && <span className="node-count">{data.count}</span>}
    <Handle type="source" position={Position.Right} />
  </motion.div>
}
function ServiceCluster({ data }: NodeProps<FlowNode<{ label: ReactNode }>>) {
  return <>{data.label}</>
}
const nodeTypes = { code: TileNode, service: ServiceCluster }
function NeonEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd }: EdgeProps) {
  const reduced = useReducedMotion()
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  return <><BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />
    {!reduced && <circle r="3.5" fill="#baf8ff" className="edge-particle"><animateMotion dur="2.4s" repeatCount="indefinite" path={path} /></circle>}
  </>
}
const edgeTypes = { neon: NeonEdge }
function Canvas(props: Props) {
  const {graph, scenario, split, replay, focus, focusTick, onSelect, onMove, failed, extracted, analysisId} = props
  const [collapsed, setCollapsed] = useState(!split || graph.nodes.length > 90)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showLinks, setShowLinks] = useState(false)
  const [reading, setReading] = useState(false)
  const shell = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [phase, setPhase] = useState(0)
  const [take, setTake] = useState(0)
  const inView = useInView(shell, { once: true, amount: 0.25 })
  const [layout, setLayout] = useState<LayoutResult | null>(null)
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null)
  const worker = useRef<Worker | null>(null)
  const ticket = useRef(0)
  const flow = useReactFlow()
  const reduced = useReducedMotion()
  const byId = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph])
  const clustered = split && phase > 0
  const ready = layout !== null
  useEffect(() => {
    const root = shell.current!
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 580))
    observer.observe(root)
    const sync = () => setFullscreen(document.fullscreenElement === root)
    document.addEventListener('fullscreenchange', sync)
    return () => { observer.disconnect(); document.removeEventListener('fullscreenchange', sync) }
  }, [])
  useEffect(() => {
    setPhase(split && (reduced || !!extracted) ? 2 : 0)
    if (!ready || !split || !inView || reduced || extracted) return
    const move = window.setTimeout(() => setPhase(1), 1450)
    const flows = window.setTimeout(() => setPhase(2), 3200)
    return () => { clearTimeout(move); clearTimeout(flows) }
  }, [split, replay, take, ready, reduced, inView, !!extracted])
  useEffect(() => {
    const instance = new Worker(new URL('./workers/graph-layout.ts', import.meta.url), { type: 'module' })
    worker.current = instance
    instance.onmessage = (e: MessageEvent<LayoutResult>) => { if (e.data.ticket === ticket.current) setLayout(e.data) }
    return () => { instance.terminate(); worker.current = null }
  }, [])
  const items = useMemo(() => graph.nodes.filter(n => {
    if (split && (n.kind === 'PACKAGE' || !scenario?.assignment[n.kind === 'ENDPOINT' ? n.parentId! : n.id])) return false
    if (collapsed && n.kind !== 'PACKAGE' && !split && n.packageName !== expanded) return false
    if (collapsed && split && n.id !== focus && (n.kind === 'ENDPOINT' || (n.packageName !== expanded
      && scenario?.services.find(s => s.id === scenario.assignment[n.id])?.types[0] !== n.id))) return false
    return true
  }), [graph, collapsed, expanded, split, focus, scenario])
  const grouping = useMemo(() => {
    const result: Record<string, string> = {}
    for (const n of items) {
      const service = scenario?.assignment[n.kind === 'ENDPOINT' ? n.parentId! : n.id]
      result[n.id] = split && service ? (extracted && !extracted.includes(service) ? 'monolithe' : service) : n.packageName
    }
    return result
  }, [items, scenario, split, extracted])
  const groups = useMemo(() => [...new Set(Object.values(grouping))].sort(), [grouping])
  useEffect(() => {
    worker.current?.postMessage({ ticket: ++ticket.current, nodes: items.map(n => ({ id: n.id, kind: n.kind, group: grouping[n.id] })), groups, split, narrow })
  }, [items, groups, grouping, split, narrow])
  useEffect(() => {
    if (!layout) return
    const timer = window.setTimeout(() => { void flow.fitView({ padding: 0.13, duration: reduced ? 0 : 540, maxZoom: fullscreen ? 1.4 : 1.12 }) }, 90)
    return () => clearTimeout(timer)
  }, [layout, reduced, flow, clustered, fullscreen, take, replay, reading])
  useEffect(() => {
    setReading(false)
  }, [focusTick, replay])
  useEffect(() => {
    if (focus && byId.has(focus) && (!split || byId.get(focus)?.kind !== 'PACKAGE')) {
      setExpanded(byId.get(focus)!.packageName)
      const timer = window.setTimeout(() => { void flow.fitView({ nodes: [{ id: focus }], duration: reduced ? 0 : 450, maxZoom: 1.25 }) }, 700)
      return () => clearTimeout(timer)
    }
  }, [focusTick, focus, byId, flow, reduced, split])
  const packageCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of graph.nodes) if (n.kind === 'CLASS' || n.kind === 'ENTITY') counts.set(n.packageName, (counts.get(n.packageName) ?? 0) + 1)
    return counts
  }, [graph])
  const points = split && !clustered ? layout?.start : layout?.positions
  const nodes: FlowNode[] = items.flatMap((n, i) => {
    const pos = points?.[n.id]
    if (!pos) return []
    const group = grouping[n.id]
    return [{ id: n.id, type: 'code', position: drag?.id === n.id ? { x: drag.x, y: drag.y } : pos,
      draggable: split && phase === 2 && !extracted && (n.kind === 'CLASS' || n.kind === 'ENTITY'), className: drag ? '' : 'moving-node',
      style: { transitionDelay: !reduced && phase === 1 ? (i % 7) * 45 + 'ms' : '0ms' },
      data: { label: n.kind === 'PACKAGE' ? (n.label.split('.').pop() || n.label) : n.label,
        description: n.kind === 'PACKAGE' ? n.label : kindLabel[n.kind],
        count: n.kind === 'PACKAGE' ? packageCounts.get(n.packageName) ?? 0 : undefined,
        kind: n.kind, color: clustered && group !== 'monolithe' ? serviceColor(group) : kindColor[n.kind],
        alert: n.concentrated || n.cyclic || failed.includes(group), faded: failed.length > 0 && !failed.includes(group),
        selected: n.id === focus, layer: ['PACKAGE','CLASS','ENTITY','ENDPOINT'].indexOf(n.kind) } }]
  })
  if (split && layout && points) for (const group of clustered ? groups : ['monolithe']) {
    const members = clustered ? items.filter(n => grouping[n.id] === group) : items
    const positions = members.map(n => points[n.id]).filter(Boolean)
    if (!positions.length) continue
    const left = Math.min(...positions.map(p => p.x)) - 14
    const top = Math.min(...positions.map(p => p.y)) - 45
    const right = Math.max(left + 474, Math.max(...positions.map(p => p.x)) + 232)
    const bottom = Math.max(...positions.map(p => p.y)) + 51
    const service = scenario?.services.find(s => s.id === group)
    const color = group === 'monolithe' ? '#9eaccc' : serviceColor(group)
    const count = service?.types.length ?? scenario?.services.filter(s => !extracted?.includes(s.id)).reduce((sum, s) => sum + s.types.length, 0) ?? 0
    nodes.push({ id: 'cluster:' + group, type: 'service', position: {x:left, y:top}, draggable: false, selectable: false, zIndex: -1,
      className: 'service-cluster', style: { width: right-left, height: bottom-top, borderColor: color + '66',
        '--service-color': color } as CSSProperties,
      data: { label: <div className="cluster-heading"><span className="cluster-dot" /><span>{service?.name ?? 'Monolithe'}</span>
        <small>{count} {count === 1 ? 'type' : 'types'}</small></div> } })
  }
  const visibleIds = new Set(nodes.map(n => n.id))
  const edges = useMemo(() => {
    const seen = new Set<string>()
    const visible = new Set(items.map(n => n.id))
    if ((split && phase !== 2) || (!showLinks && !focus)) return []
    return graph.edges.flatMap(e => {
      function visibleId(id: string) {
        if (visible.has(id)) return id
        const n = byId.get(id)
        return !split && n ? 'package:' + n.packageName : ''
      }
      const source = visibleId(e.source), target = visibleId(e.target)
      const key = source + '|' + target + '|' + e.relation
      if (source === target || !visible.has(source) || !visible.has(target) || seen.has(key)) return []
      if (e.relation === 'CONTAINS') return []
      if (focus && !showLinks && e.source !== focus && e.target !== focus && source !== focus && target !== focus) return []
      seen.add(key)
      const api = clustered && e.relation === 'CALL' && grouping[source] !== grouping[target]
      return [{ id: e.id, source, target, type: api ? 'neon' : undefined, className: api ? 'particle-edge' : '',
        markerEnd: { type: MarkerType.ArrowClosed, color: api ? '#67e8f9' : '#b3a5d2' },
        label: api ? undefined : relationLabels[e.relation].verb,
        labelStyle: { fill: '#e6edff', fontSize: 11 }, labelBgStyle: { fill: '#112138', fillOpacity: 0.95 },
        style: { stroke: api ? '#67e8f9' : '#7767a0', opacity: api ? 1 : 0.55 } }]
    })
  }, [items, graph, byId, split, clustered, grouping, phase, focus, showLinks])
  return <div className={'graph-shell' + (split ? ' split-view' : '')} ref={shell}><div className="graph-header"><div><span className="graph-eyebrow">{split ? 'ARCHITECTURE CIBLE' : 'EXPLORATION DU MONOLITHE'}</span><h3>{split ? 'Répartition des services' : 'Vue par package'}</h3>
    <p>{split ? 'Chaque couleur représente un service. Sélectionnez une classe pour voir ses relations.' : 'Sélectionnez un package pour explorer son contenu.'}</p></div><div className="graph-summary"><Layers3 size={16} /> {split ? scenario?.services.length ?? 0 : packageCounts.size} {split ? 'services' : 'packages'}</div></div>
    <div className="graph-tools"><button onClick={() => {setCollapsed(!collapsed); setExpanded(null)}}>{collapsed ? 'Afficher tous les éléments' : split ? 'Résumer les services' : 'Regrouper par package'}</button>
    <button className={showLinks ? 'tool-active' : ''} onClick={() => { setShowLinks(!showLinks); setReading(false) }}>{showLinks ? 'Masquer les liens techniques' : 'Liens techniques'}</button>
    {collapsed && <select aria-label="Développer un package" value={expanded ?? ''} onChange={e => setExpanded(e.target.value)}><option value="">Vue groupée</option>
      {[...new Set(graph.nodes.map(n => n.packageName))].sort().map(p => <option key={p}>{p}</option>)}</select>}
    {split && !extracted && <button className="icon-tool" onClick={() => { setReading(false); setTake(value => value + 1) }}><RotateCcw size={14}/> Rejouer</button>}
    {document.fullscreenEnabled && <button className="icon-tool" onClick={() => void (fullscreen ? document.exitFullscreen() : shell.current?.requestFullscreen())?.catch(() => {})}>
      {fullscreen ? <Minimize size={14}/> : <Maximize size={14}/>}{fullscreen ? 'Quitter le plein écran' : 'Plein écran'}</button>}
    <span>{items.length} éléments visibles</span></div>
    <div className="graph-reading-switch"><p>{reading ? 'Suivez le sens de la flèche, puis ouvrez la preuve.' : 'Pour présenter les relations au jury, suivez un lien à la fois.'}</p>
      <button className={reading ? 'active' : ''} aria-pressed={reading} onClick={() => { setReading(!reading); setShowLinks(false) }}>
        {reading ? <Layers3 size={16}/> : <Route size={16}/>} {reading ? 'Revenir au graphe' : 'Lire les relations'}</button></div>
    {reading && <RelationReader graph={graph} scenario={scenario} split={split} focus={focus} extracted={extracted} analysisId={analysisId}
      onLocate={node => { setReading(false); onSelect(node) }}/>}
    {!reading && split && !extracted && <ol className="split-chapters" aria-label="Progression de la séparation">
      {['Monolithe', 'Répartition', 'Appels à adapter'].map((name, i) => <li key={name} aria-current={i === phase ? 'step' : undefined} className={i <= phase ? 'reached' : ''}>
        <b>0{i + 1}</b> {name}</li>)}
    </ol>}
    <div className="graph-canvas" hidden={reading} style={split && narrow && !fullscreen ? { height: Math.min(860, Math.max(440, groups.length * 68 + items.length * 20)) } : undefined}><ReactFlow nodes={nodes} edges={edges.filter(e => visibleIds.has(e.source) && visibleIds.has(e.target))}
      nodeTypes={nodeTypes} edgeTypes={edgeTypes} minZoom={0.06} maxZoom={2} nodesConnectable={false} deleteKeyCode={null}
      onNodeClick={(_, n) => { const node = byId.get(n.id); if (node) { onSelect(node); if (collapsed && node.kind === 'PACKAGE') setExpanded(node.packageName) } }}
      onNodeDrag={(_, n) => setDrag({ id: n.id, ...n.position })}
      onNodeDragStop={(_, n) => { setDrag(null); if (!layout || !scenario) return
        const eligible = Object.entries(layout.anchors).filter(([id]) => scenario.services.some(s => s.id === id))
        const closest = eligible.sort(([,a],[,b]) => Math.hypot(n.position.x-a.x,n.position.y-a.y) - Math.hypot(n.position.x-b.x,n.position.y-b.y))[0]
        if (closest && closest[0] !== grouping[n.id]) onMove(n.id, closest[0])
      }}><Background color="#344158" gap={24} /><Controls showInteractive={false} /></ReactFlow></div>
    {!reading && split && scenario && phase === 2 && <CallFlows graph={graph} scenario={scenario} extracted={extracted} onSelect={onSelect}/>}
    <div className="legend">{split
      ? scenario?.services.map(service => <span key={service.id}><i style={{ background: serviceColor(service.id) }} />{service.name}</span>)
      : (Object.keys(kindLabel) as Kind[]).map(k => <span key={k}><i style={{ background: kindColor[k] }} />{kindLabel[k]}</span>)}
      <span><i style={{background:'#fb7185'}}/>Cycle ou classe centrale</span><span className="legend-hint">Cliquer pour explorer <ArrowRight size={13} /></span></div>
  </div>
}
export default function GraphView(props: Props) { return <ReactFlowProvider key={props.split ? 'split' : 'xray'}><Canvas {...props} /></ReactFlowProvider> }
