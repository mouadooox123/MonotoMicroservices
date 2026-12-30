import { useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph3D from 'react-force-graph-3d'
import type { CodeGraph, CodeNode, Scenario } from './architecture'
import { kindColor, kindLabel, serviceColor } from './architecture'

interface Props {
  graph: CodeGraph
  scenario: Scenario | null
  split: boolean
  onSelect: (node: CodeNode) => void
}
interface SpatialNode {
  id: string
  name: string
  color: string
  fx: number
  fy: number
  fz: number
  original: CodeNode
}
interface SpatialLink { source: string; target: string }

export default function Graph3D({graph,scenario,split,onSelect}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({width: 800, height: 520})
  const [showLinks, setShowLinks] = useState(false)
  const [selected, setSelected] = useState<CodeNode | null>(null)
  const [visibleCount, setVisibleCount] = useState(30)
  const grouped = graph.nodes.length > 300
  useEffect(() => {
    const observer = new ResizeObserver(entries => {
      const width = Math.max(250, entries[0].contentRect.width)
      setSize({width, height:width < 600 ? 440 : 520})
    })
    if (container.current) observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  const data = useMemo(() => {
    const visible = graph.nodes.filter(node => grouped ? node.kind === 'PACKAGE' : node.kind !== 'PACKAGE'
      && (!split || !scenario || !!scenario.assignment[node.kind === 'ENDPOINT' ? node.parentId! : node.id]))
    const ids = new Set(visible.map(node => node.id))
    const lookup = new Map(graph.nodes.map(node => [node.id, node]))
    const groups = [...new Set(visible.map(node => split && scenario
      ? scenario.assignment[node.kind === 'ENDPOINT' ? node.parentId! : node.id] ?? node.packageName
      : node.packageName))].sort()
    const indicesByGroup = new Map<string, number>()
    const nodes: SpatialNode[] = visible.map((node,index) => {
      const group = split && scenario ? scenario.assignment[node.kind === 'ENDPOINT' ? node.parentId! : node.id] ?? node.packageName : node.packageName
      const groupIndex = Math.max(0, groups.indexOf(group))
      const angle = groupIndex * Math.PI * 2 / Math.max(groups.length, 1)
      const localIndex = indicesByGroup.get(group) ?? 0
      indicesByGroup.set(group, localIndex + 1)
      const radius = grouped ? 0 : 18 + Math.sqrt(localIndex) * 9
      const localAngle = localIndex * 2.39996
      return {
        id:node.id, name:node.label, original:node,
        color:split && group.startsWith('svc-') ? serviceColor(group) : kindColor[node.kind],
        fx: Math.cos(angle) * 125 + Math.cos(localAngle) * radius,
        fy: Math.sin(angle) * 85 + Math.sin(localAngle) * radius,
        fz: ((index % 5) - 2) * 13,
      }
    })
    const seen = new Set<string>()
    const links: SpatialLink[] = graph.edges.flatMap(edge => {
      if (edge.relation === 'CONTAINS') return []
      const source = grouped ? 'package:' + lookup.get(edge.source)?.packageName : edge.source
      const target = grouped ? 'package:' + lookup.get(edge.target)?.packageName : edge.target
      const key = source + '|' + target
      if (!ids.has(source) || !ids.has(target) || source === target || seen.has(key)) return []
      seen.add(key)
      return [{source,target}]
    })
    return {nodes,links:showLinks ? links : []}
  },[graph,scenario,split,grouped,showLinks])

  return <div className="graph-shell"><div className="graph-header"><div><span className="graph-eyebrow">EXPLORATION EN 3D</span>
    <h3>{split ? 'Services dans l’espace' : 'Vue spatiale du monolithe'}</h3>
    <p>Faites glisser pour tourner, utilisez la molette pour zoomer et cliquez sur un élément.</p></div></div>
    <div className="graph-tools"><button onClick={() => setShowLinks(!showLinks)}>{showLinks ? 'Masquer les relations' : 'Afficher les relations'}</button>
      <span>{grouped ? 'Vue regroupée par package' : data.nodes.length + ' éléments visibles'}</span></div>
    <div className="spatial-layout"><div className="graph-3d" ref={container}><ForceGraph3D width={size.width} height={size.height}
      graphData={data} backgroundColor="#090f1c" nodeLabel="name" nodeColor="color" nodeVal={5}
      linkColor={() => '#577697'} linkOpacity={0.38} enableNodeDrag={false} cooldownTicks={0}
      onNodeClick={node => { const selectedNode = (node as SpatialNode).original; setSelected(selectedNode); onSelect(selectedNode) }}/></div>
      <aside className="spatial-list" aria-label="Éléments de la vue 3D"><h4>Éléments</h4>
        <p>Sélectionnez un élément pour voir ses informations.</p>
        <ul>{data.nodes.slice(0, visibleCount).map(node => <li key={node.id}>
          <button className={selected?.id === node.id ? 'active' : ''} onClick={() => {setSelected(node.original);onSelect(node.original)}}>
            <i style={{background:node.color}}/><span><strong>{node.name}</strong><small>{kindLabel[node.original.kind]}</small></span>
          </button></li>)}</ul>
        {visibleCount < data.nodes.length && <button className="more-button" onClick={() => setVisibleCount(value => value + 30)}>Afficher plus</button>}
      </aside></div>
    {selected && <div className="legend"><span>Élément sélectionné · {selected.label}</span></div>}
  </div>
}
