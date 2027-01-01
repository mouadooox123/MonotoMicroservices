import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, ArrowRight, Boxes, Braces, ChevronLeft, ChevronRight, FileCode2, RotateCcw, TriangleAlert, X } from 'lucide-react'
import type { CodeEdge, CodeGraph, CodeNode, Scenario, SourceFile } from './architecture'
import { kindColor, serviceColor } from './architecture'
import { responseBody } from './analysis'
import { relationLabels, relationPairs } from './relation-model'
import type { ReadableRelation } from './relation-model'
import type { SourceRange } from './analysis'
import './relations.css'

const SourceViewer = lazy(() => import('./SourceViewer'))
interface Props {
  graph: CodeGraph
  scenario: Scenario | null
  split: boolean
  extracted?: string[]
  focus: string | null
  analysisId?: string
  onLocate: (node: CodeNode) => void
}
function EvidenceDialog({ analysisId, source, close }: { analysisId: string; source: SourceRange; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="relation-source-dialog" onClose={close} aria-label="Preuve de la relation">
    <button className="relation-close" autoFocus aria-label="Fermer la preuve" onClick={() => dialog.current?.close()}><X size={20}/></button>
    <Suspense fallback={<p>Chargement de la source…</p>}><SourceViewer analysisId={analysisId} source={source}/></Suspense>
  </dialog>
}
function FlowArrow({ reverse, active, label, replay }: { reverse?: boolean; active: boolean; label: string; replay: number }) {
  const reduced = useReducedMotion()
  const id = useId().replace(/:/g, '')
  const path = reverse ? 'M176 16 H4' : 'M4 16 H176'
  return <div className={'reader-arrow' + (active ? ' active' : '') + (reverse ? ' reverse' : '')}>
    <span>{label}</span>
    <svg viewBox="0 0 180 32" role="img" aria-label={reverse ? 'Flèche de droite à gauche' : 'Flèche de gauche à droite'}>
      <defs><marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M0 0 L9 5 L0 10" fill="none" stroke="currentColor" strokeWidth="1.6"/></marker></defs>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" markerEnd={'url(#' + id + ')'} />
      {active && !reduced && <circle key={replay} r="4" fill="currentColor"><animateMotion dur="2.3s" repeatCount="indefinite" path={path}/></circle>}
    </svg>
  </div>
}

export default function RelationReader({ graph, scenario, split, extracted, focus, analysisId, onLocate }: Props) {
  const [kind, setKind] = useState<ReadableRelation>('CALL')
  const [selectedOnly, setSelectedOnly] = useState(!!focus)
  const [key, setKey] = useState('')
  const [direction, setDirection] = useState(0)
  const [siteIndex, setSiteIndex] = useState(0)
  const [replay, setReplay] = useState(0)
  const [source, setSource] = useState<SourceRange | null>(null)
  const [snippet, setSnippet] = useState('')
  const [sourceError, setSourceError] = useState('')
  const [loading, setLoading] = useState(false)
  const cache = useRef(new Map<string, string>())
  const reduced = useReducedMotion()
  const nodes = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph])
  const pairs = useMemo(() => relationPairs(graph, kind, scenario, split, extracted, selectedOnly ? focus : null),
    [graph, kind, scenario, split, extracted, selectedOnly, focus])
  const index = Math.max(0, pairs.findIndex(p => p.key === key))
  const pair = pairs[index]
  const reverse = !!pair?.backward.length && direction === 1
  const sites = pair ? reverse ? pair.backward : pair.forward : []
  const evidence: CodeEdge | undefined = sites[Math.min(siteIndex, sites.length - 1)]
  const range = evidence?.evidence
  const file = range?.file
  const codeFrom = evidence ? nodes.get(evidence.source) : null
  const codeTo = evidence ? nodes.get(evidence.target) : null
  const from = pair ? reverse ? pair.to : pair.from : ''
  const to = pair ? reverse ? pair.from : pair.to : ''
  const name = (id: string) => split ? scenario?.services.find(s => s.id === id)?.name ?? 'Monolithe' : nodes.get(id)?.label ?? id
  const color = (id: string) => split ? id === 'monolithe' ? '#b6c5df' : serviceColor(id) : kindColor[nodes.get(id)?.kind ?? 'CLASS']
  const relation = relationLabels[kind]
  const signature = pair?.key
  useEffect(() => { setDirection(0); setSiteIndex(0); setSource(null) }, [signature, kind])
  useEffect(() => { setSiteIndex(0) }, [direction])
  useEffect(() => {
    setSnippet(''); setSourceError(''); setLoading(false)
    if (!analysisId || !file) return
    const request = new AbortController()
    const cacheKey = analysisId + '/' + file
    const saved = cache.current.get(cacheKey)
    if (saved !== undefined) { setSnippet(saved); return }
    setLoading(true)
    fetch('/api/analyses/' + analysisId + '/source?path=' + encodeURIComponent(file), { signal: request.signal })
      .then(responseBody<SourceFile>).then(result => {
        if (request.signal.aborted) return
        cache.current.set(cacheKey, result.text); setSnippet(result.text)
      }).catch(() => { if (!request.signal.aborted) setSourceError('La source n’est pas disponible pour cette relation.') })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [analysisId, file])
  const lines = snippet && range ? snippet.split(/\r?\n/).slice(Math.max(0, range.startLine - 1), Math.min(range.endLine, range.startLine + 1)) : []
  const choose = (position: number) => { setKey(pairs[position].key); setDirection(0); setSiteIndex(0); setReplay(n => n + 1) }
  const Icon = split ? Boxes : Braces

  return <section className="relation-reader" aria-label="Lecture guidée des relations">
    <div className="reader-intro"><div><span className="graph-eyebrow">COMPRENDRE LES DÉPENDANCES</span>
      <h3>Qui dépend de qui ?</h3><p>Une relation à la fois, avec son sens et sa preuve dans le code.</p></div>
      <span className="reader-step">{pairs.length ? index + 1 : 0} / {pairs.length}</span></div>
    <div className="reader-controls">
      <label>Relation<select value={kind} onChange={e => { setKind(e.target.value as ReadableRelation); setKey('') }}>
        {(Object.keys(relationLabels) as ReadableRelation[]).map(value => <option key={value} value={value}>{relationLabels[value].label}</option>)}
      </select></label>
      {focus && <label className="reader-check"><input type="checkbox" checked={selectedOnly} onChange={e => { setSelectedOnly(e.target.checked); setKey('') }}/>Liens de l’élément sélectionné</label>}
      {pair && <label className="reader-picker">Parcours<select aria-label="Choisir une relation" value={pair.key} onChange={e => { setKey(e.target.value); setDirection(0); setSiteIndex(0) }}>
        {pairs.map(p => <option value={p.key} key={p.key}>{name(p.from)} {p.backward.length ? '↔' : '→'} {name(p.to)}</option>)}
      </select></label>}
    </div>
    {!pair ? <p className="reader-empty">Aucune relation de ce type dans ce périmètre.{selectedOnly ? ' Décochez le filtre pour explorer le reste du projet.' : ''}</p>
      : <>
      <div className="reader-direction" aria-label="Sens de lecture">
        <button className={!reverse ? 'active' : ''} aria-pressed={!reverse} onClick={() => setDirection(0)}>1 · Aller <ArrowRight size={15}/></button>
        {pair.backward.length > 0 && <button className={reverse ? 'active' : ''} aria-pressed={reverse} onClick={() => setDirection(1)}>2 · Retour <ArrowLeft size={15}/></button>}
        <button className="reader-replay" onClick={() => setReplay(n => n + 1)}><RotateCcw size={14}/> Rejouer ce lien</button>
      </div>
      <div className="reader-diagram">
        <motion.div className={'reader-node' + (!reverse ? ' speaking' : '')} style={{ '--reader-color': color(pair.from) } as CSSProperties}
          animate={{ opacity: reverse ? 0.8 : 1 }} transition={{ duration: reduced ? 0 : 0.3 }}>
          <Icon size={24}/><small>{split ? 'Service candidat' : 'Type Java'}</small><strong>{name(pair.from)}</strong>
          {!split && <span>{nodes.get(pair.from)?.packageName}</span>}
        </motion.div>
        <div className="reader-connectors">
          <FlowArrow active={!reverse} label={relation.verb} replay={replay}/>
          {pair.backward.length > 0 && <FlowArrow reverse active={reverse} label={kind === 'CALL' ? 'appelle en retour' : 'relation en retour'} replay={replay}/>}
        </div>
        <motion.div className={'reader-node' + (reverse ? ' speaking' : '')} style={{ '--reader-color': color(pair.to) } as CSSProperties}
          animate={{ opacity: reverse ? 1 : 0.8 }} transition={{ duration: reduced ? 0 : 0.3 }}>
          <Icon size={24}/><small>{split ? 'Service candidat' : 'Type Java'}</small><strong>{name(pair.to)}</strong>
          {!split && <span>{nodes.get(pair.to)?.packageName}</span>}
        </motion.div>
      </div>
      <div className="reader-explanation" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}><motion.div key={pair.key + direction + kind} initial={{ opacity: reduced ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: reduced ? 1 : 0 }} transition={{ duration: 0.15 }}>
          <p className="reader-sentence"><strong style={{ color: color(from) }}>{name(from)}</strong> {relation.verb} <strong style={{ color: color(to) }}>{name(to)}</strong>.</p>
          <p>{relation.explanation}</p>
          {split && <p>Ces éléments appartiennent à des services proposés. Les appels réseau restent à concevoir et à valider.</p>}
        </motion.div></AnimatePresence>
      </div>
      {pair.backward.length > 0 && <div className="reader-cycle"><TriangleAlert size={18}/>
        <p><strong>Dépendance réciproque</strong>{kind === 'CALL'
          ? 'Les appels vont dans les deux sens. Ce lien de retour est à examiner avant de séparer les déploiements. Il ne prouve pas une récursion infinie.'
          : 'Une relation de même type existe dans les deux sens. Examinez les deux preuves.'}</p></div>}
      <div className="reader-proof">
        <div className="reader-proof-heading"><span><FileCode2 size={17}/>Preuve dans les sources</span><small>{sites.length} {sites.length === 1 ? 'emplacement' : 'emplacements'}</small></div>
        {sites.length > 1 && <select aria-label="Choisir un emplacement source" value={Math.min(siteIndex, sites.length - 1)} onChange={e => setSiteIndex(Number(e.target.value))}>
          {sites.map((site, i) => <option value={i} key={site.id}>{nodes.get(site.source)?.label} → {nodes.get(site.target)?.label} · {site.evidence?.file.split('/').pop()} L{site.evidence?.startLine}</option>)}
        </select>}
        {evidence && <p className="reader-code-path">{codeFrom?.label} → {codeTo?.label}</p>}
        {range && <code className="reader-file">{range.file.split('/').pop()} · ligne {range.startLine}</code>}
        {loading ? <p className="reader-source-state">Lecture de la source…</p> : sourceError ? <p className="reader-source-state" role="status">{sourceError}</p>
          : lines.length > 0 && <pre className="reader-snippet"><code>{lines.map((line, i) => <span key={i}><b>{range!.startLine + i}</b>{line}</span>)}</code></pre>}
        <div className="reader-proof-actions">
          {range && analysisId && <button onClick={() => setSource(range)}><FileCode2 size={15}/> Voir le code complet</button>}
          {codeFrom && <button onClick={() => onLocate({ ...codeFrom, source: range ?? codeFrom.source })}>Localiser dans le graphe <ArrowRight size={15}/></button>}
        </div>
      </div>
      <div className="reader-navigation">
        <button disabled={index === 0} onClick={() => choose(index - 1)}><ChevronLeft size={16}/>Précédente</button>
        <span>{index + 1} / {pairs.length} relations regroupées</span>
        <button disabled={index === pairs.length - 1} onClick={() => choose(index + 1)}>Suivante<ChevronRight size={16}/></button>
      </div>
    </>}
    {source && analysisId && <EvidenceDialog source={source} analysisId={analysisId} close={() => setSource(null)}/>}
  </section>
}
