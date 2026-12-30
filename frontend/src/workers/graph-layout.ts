import type { Kind } from '../architecture'

export interface LayoutInput {
  ticket: number
  nodes: { id: string; kind: Kind; group: string }[]
  groups: string[]
  split: boolean
  narrow: boolean
}

export interface LayoutResult {
  ticket: number
  positions: Record<string, { x: number; y: number }>
  anchors: Record<string, { x: number; y: number }>
  start: Record<string, { x: number; y: number }>
}

const layer: Record<Kind, number> = { PACKAGE: 0, CLASS: 1, ENTITY: 2, ENDPOINT: 3 }

self.onmessage = (event: MessageEvent<LayoutInput>) => {
  const { nodes, groups, split, narrow, ticket } = event.data
  const positions: LayoutResult['positions'] = {}
  const anchors: LayoutResult['anchors'] = {}
  const start: LayoutResult['start'] = {}
  const byGroup = new Map<string, LayoutInput['nodes']>()
  for (const node of nodes) {
    if (!byGroup.has(node.group)) byGroup.set(node.group, [])
    byGroup.get(node.group)!.push(node)
  }
  const columns = narrow ? 1 : groups.length === 4 ? 2 : Math.min(3, Math.max(1, groups.length))
  const expanded = !split && nodes.some(n => n.kind !== 'PACKAGE')
  const width = split ? 506 : expanded ? 432 : 295
  const dx = split ? 228 : 188
  const dy = split ? 47 : 70
  const rowHeight = new Map<number, number>()
  groups.forEach((group, index) => {
    const count = (byGroup.get(group) ?? []).filter(n => n.kind !== 'PACKAGE').length
    const row = Math.floor(index / columns)
    rowHeight.set(row, Math.max(rowHeight.get(row) ?? 0, (split ? 75 : 110) + Math.ceil(count / 2) * dy))
  })
  const rowStart: number[] = [0]
  for (let row = 1; row < rowHeight.size; row++) rowStart.push(rowStart[row - 1] + rowHeight.get(row - 1)!)
  groups.forEach((group, index) => {
    const items = (byGroup.get(group) ?? []).sort((a, b) => layer[a.kind] - layer[b.kind] || (a.id < b.id ? -1 : 1))
    const x = (index % columns) * width
    const top = rowStart[Math.floor(index / columns)]
    anchors[group] = { x: x + dx / 2, y: top + Math.max(0, Math.ceil(items.length / 2) - 1) * dy / 2 }
    let position = 0
    for (const node of items) {
      if (node.kind === 'PACKAGE' && !split) {
        positions[node.id] = { x: x + (expanded ? 55 : 0), y: top }
        continue
      }
      positions[node.id] = { x: x + (position % 2) * dx, y: top + (split ? 0 : 90) + Math.floor(position / 2) * dy }
      position++
    }
  })
  if (split) {
    const cols = Math.max(1, Math.min(narrow ? 2 : 4, Math.ceil(Math.sqrt(nodes.length))))
    const ordered = [...nodes].sort((a, b) => layer[a.kind] - layer[b.kind] || a.id.localeCompare(b.id, 'en'))
    const x0 = ((columns - 1) * width + dx - (cols - 1) * dx) / 2
    const y0 = (Array.from(rowHeight.values()).reduce((sum, n) => sum + n, 0) - 75 - Math.ceil(nodes.length / cols) * dy) / 2
    ordered.forEach((n, i) => { start[n.id] = { x: x0 + (i % cols) * dx, y: y0 + Math.floor(i / cols) * dy } })
  }
  self.postMessage({ ticket, positions, anchors, start } satisfies LayoutResult)
}
