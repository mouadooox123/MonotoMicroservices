import {
  ArrowDownToLine, ArrowRight, Boxes, Check, CircleAlert, CloudUpload, FileCode2, FileText,
  GitFork, Info, Layers3, ScanLine, ShieldCheck, Workflow,
} from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { location, responseBody } from './analysis'
import type { AcceptedAnalysis, Progress, Report } from './analysis'
import type { Blast, CodeGraph, CodeNode, Options, Scenario } from './architecture'
import { asNumber, postJson, serviceColor } from './architecture'
import ProposalAssessment from './ProposalAssessment'
const GraphView = lazy(() => import('./GraphView'))
const Archi = lazy(() => import('./Archi'))
const ExportPanel = lazy(() => import('./ExportPanel'))
const Graph3D = lazy(() => import('./Graph3D'))
const SourceViewer = lazy(() => import('./SourceViewer'))
const MetricChart = lazy(() => import('./MetricChart'))

const STEPS = ['Import', 'Rayon X', 'Proposition', 'Séparation', 'Métriques', 'Export']
const MAX_FILE_BYTES = 16 * 1024 * 1024
const TYPE_LABELS: Record<string, string> = {
  CLASS: 'Classe', INTERFACE: 'Interface', ENUM: 'Énumération', RECORD: 'Record', ANNOTATION: 'Annotation',
}

export function App() {
  const input = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const failureTimers = useRef<number[]>([])
  const [dragging, setDragging] = useState(false)
  const [loading, setLoading] = useState(false)
  const [job, setJob] = useState<AcceptedAnalysis | null>(null)
  const [fileName, setFileName] = useState('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [reconnecting, setReconnecting] = useState(false)
  const [step, setStep] = useState(0)
  const [graph, setGraph] = useState<CodeGraph | null>(null)
  const nodeMap = useMemo(() => new Map(graph?.nodes.map(node => [node.id, node])), [graph])
  const preview = useRef<HTMLDivElement>(null)
  const scrollToPreview = useRef(false)
  const [options, setOptions] = useState<Options | null>(null)
  const [proposal, setProposal] = useState('')
  const [scenario, setScenario] = useState<Scenario | null>(null)
  const [moves, setMoves] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<CodeNode | null>(null)
  const [replay, setReplay] = useState(0)
  const [focusTick, setFocusTick] = useState(0)
  const [migrationStage, setMigrationStage] = useState<number | null>(null)
  const [failedServices, setFailedServices] = useState<string[]>([])
  const [failureChoice, setFailureChoice] = useState('')
  const [view3d, setView3d] = useState(false)
  const [showSource, setShowSource] = useState(false)
  const demoStarted = useRef(false)
  const [presenting, setPresenting] = useState(false)

  useEffect(() => {
    if (demoStarted.current || new URLSearchParams(window.location.search).get('demo') !== 'archi') return
    demoStarted.current = true
    demo('ecommerce', 'ecommerce-monolith.zip')
    setPresenting(true)
  }, [])

  useEffect(() => {
    if (presenting && options) setStep(1)
  }, [presenting, options])

  function clearFailure() {
    failureTimers.current.forEach(window.clearTimeout)
    failureTimers.current = []
    setFailedServices([])
  }

  useEffect(() => () => { failureTimers.current.forEach(window.clearTimeout) }, [])

  useEffect(() => {
    if (!job) return
    const events = new EventSource(job.eventsUrl)
    const request = new AbortController()
    let timeout: number | undefined

    events.onmessage = async (message) => {
      window.clearTimeout(timeout)
      timeout = undefined
      setReconnecting(false)
      const update = JSON.parse(message.data) as Progress
      setProgress(update)
      if (update.stage === 'FAILED') {
        events.close()
        setError(update.message)
        setLoading(false)
      }
      if (update.stage === 'COMPLETE') {
        events.close()
        try {
          const response = await fetch(job.resultUrl, { signal: request.signal })
          setReport(await responseBody<Report>(response))
          const [graphResponse, optionsResponse] = await Promise.all([
            fetch('/api/analyses/' + job.id + '/graph', { signal: request.signal }),
            fetch('/api/analyses/' + job.id + '/proposals', { signal: request.signal }),
          ])
          setGraph(await responseBody<CodeGraph>(graphResponse))
          const choices = await responseBody<Options>(optionsResponse)
          setOptions(choices)
          setProposal(choices.recommendedId ?? choices.proposals[0]?.id ?? '')
        } catch (failure) {
          if (!request.signal.aborted) setError(errorMessage(failure))
        } finally {
          if (!request.signal.aborted) setLoading(false)
        }
      }
    }

    events.onerror = () => {
      setReconnecting(true)
      if (timeout === undefined) {
        timeout = window.setTimeout(() => {
          events.close()
          setReconnecting(false)
          setLoading(false)
          setError('Le suivi a été interrompu. Vous pouvez relancer l’analyse.')
        }, 15_000)
      }
    }

    return () => {
      window.clearTimeout(timeout)
      events.close()
      request.abort()
    }
  }, [job])

  useEffect(() => {
    if (!job || !proposal) return
    const controller = new AbortController()
    fetch('/api/analyses/' + job.id + '/scenario', postJson({ proposal, moves }, controller.signal))
      .then(responseBody<Scenario>).then(value => { if (!controller.signal.aborted) setScenario(value) }).catch(failure => {
        if (!controller.signal.aborted) setError(errorMessage(failure))
      })
    return () => controller.abort()
  }, [job, proposal, moves])

  useEffect(() => {
    if (!scenario || !scrollToPreview.current || !preview.current) return
    scrollToPreview.current = false
    preview.current.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block:'start' })
  }, [scenario, replay])

  function chooseProposal(id: string) {
    scrollToPreview.current = true
    if (proposal !== id || Object.keys(moves).length) setScenario(null)
    setProposal(id)
    setMoves({})
    clearFailure()
    setSelected(null)
    setShowSource(false)
    setFailureChoice('')
    setMigrationStage(null)
    setReplay(value => value + 1)
  }

  async function send(file: File) {
    if (!/\.(java|zip)$/i.test(file.name)) throw new Error('Sélectionnez un fichier .java ou une archive .zip.')
    if (file.size === 0) throw new Error('Le fichier est vide.')
    if (file.size > MAX_FILE_BYTES) throw new Error('La taille maximale d’un dépôt est de 16 Mio.')
    const form = new FormData()
    form.set('file', file)
    const response = await fetch('/api/analyses', { method: 'POST', body: form })
    setJob(await responseBody<AcceptedAnalysis>(response))
  }

  async function submit(name: string, getFile: () => Promise<File>) {
    if (loading) return
    setLoading(true)
    setJob(null)
    setPresenting(false)
    setError('')
    setReport(null)
    setGraph(null)
    setSelected(null)
    setShowSource(false)
    setOptions(null)
    setScenario(null)
    setProposal('')
    setMoves({})
    setMigrationStage(null)
    clearFailure()
    setFailureChoice('')
    setStep(0)
    setView3d(false)
    setProgress(null)
    setReconnecting(false)
    setFileName(name)
    try {
      await send(await getFile())
    } catch (failure) {
      setError(errorMessage(failure))
      setLoading(false)
    }
  }

  function choose(files: FileList | null) {
    if (!files?.length || loading) return
    if (files.length !== 1) {
      setError('Déposez un seul fichier, ou regroupez les sources dans une archive ZIP.')
      return
    }
    const file = files[0]
    void submit(file.name, async () => file)
  }

  function demo(asset: 'ecommerce' | 'java', name: string) {
    void submit(name, async () => {
      const response = await fetch('/demo/' + asset)
      if (!response.ok || response.status === 204) throw new Error('Cet exemple est momentanément indisponible.')
      const contents = await response.blob()
      if (contents.size === 0) throw new Error('Cet exemple est momentanément indisponible.')
      return new File([contents], name)
    })
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    dragDepth.current = 0
    choose(event.dataTransfer.files)
  }

  function moveType(id: string, group: string) {
    const file = graph?.nodes.find(node => node.id === id)?.source?.file
    setMoves(current => {
      const next = {...current}
      if (file) for (const node of graph?.nodes ?? []) {
        if (node.source?.file === file) delete next[node.id]
      }
      next[id] = group
      return next
    })
  }

  async function simulateFailure() {
    if (!job || !failureChoice) return
    setError('')
    clearFailure()
    try {
      const result = await responseBody<Blast>(await fetch('/api/analyses/' + job.id + '/blast',
        postJson({proposal, moves, failed:failureChoice})))
      for (const [index, wave] of result.waves.entries()) {
        failureTimers.current.push(window.setTimeout(() => {
          setFailedServices(previous => [...previous, ...wave])
        }, index * 900))
      }
    } catch (failure) { setError(errorMessage(failure)) }
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="layout top-content">
          <div className="wordmark">
            <span className="brand-mark"><GitFork size={20} strokeWidth={2.4} /></span>
            <span>Neon<span className="brand-accent">Split</span></span>
          </div>
          <div className="header-note"><span className="status-dot" /> Analyse statique Java</div>
        </div>
      </header>

      <main className="layout workspace">
        <nav className="stepper" aria-label="Étapes de l’analyse">
          <ol>
            {STEPS.map((label, index) => (
              <li key={label} aria-current={index === step ? 'step' : undefined} className={index === step ? 'active' : ''}>
                <button disabled={index > 0 && (!graph || (index >= 3 && !scenario))} onClick={() => {
                  if (index !== step) { setSelected(null); setShowSource(false) }
                  setStep(index)
                }}>
                  <span className="step-index">{index + 1}</span>
                  <span className="step-label">{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {step === 0 ? <><div className="intro">
          <h1>Importez votre <span>monolithe.</span></h1>
          <p>Explorez la structure de votre code Java et préparez sa séparation en microservices.</p>
        </div>

        <div className="work-grid">
          <section className="glass-card upload-card" aria-labelledby="upload-title">
            <div className="card-heading">
              <span className="section-icon cyan"><FileCode2 size={19} /></span>
              <h2 id="upload-title">Code source</h2>
            </div>
            <div
              className={'dropzone' + (dragging ? ' is-dragging' : '')}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = loading ? 'none' : 'copy'
              }}
              onDragEnter={(event) => {
                event.preventDefault()
                dragDepth.current++
                if (!loading) setDragging(true)
              }}
              onDragLeave={() => {
                dragDepth.current = Math.max(0, dragDepth.current - 1)
                if (dragDepth.current === 0) setDragging(false)
              }}
              onDrop={onDrop}
            >
              <div className="upload-emblem" aria-hidden="true"><CloudUpload size={33} strokeWidth={1.55} /></div>
              <p className="drop-title">Glissez-déposez votre fichier</p>
              <p className="drop-hint" id="formats">Un fichier .java ou une archive .zip Maven · 16 Mio max.</p>
              <input
                className="sr-only" type="file" accept=".java,.zip" ref={input} tabIndex={-1}
                aria-label="Fichier Java ou archive ZIP" onChange={(event) => {
                  choose(event.currentTarget.files)
                  event.currentTarget.value = ''
                }}
              />
              <button className="primary-button" type="button" disabled={loading} aria-describedby="formats"
                onClick={() => input.current?.click()}>
                <ArrowDownToLine size={17} /> Parcourir les fichiers
              </button>
            </div>
            <p className="privacy"><ShieldCheck size={17} /> Votre code est lu sans être exécuté.</p>

            {fileName && (loading || progress?.stage === 'COMPLETE') && (
              <div className="progress-box">
                <div className="progress-header">
                  <span className="current-file"><FileText size={16} />{fileName}</span>
                  <span className="percent">{progress?.percent ?? 0} %</span>
                </div>
                <progress aria-label="Progression de l’analyse" max={100} value={progress?.percent ?? 0} />
                <p role="status">{reconnecting ? 'Reconnexion au suivi…' : progress?.message ?? 'Envoi du fichier…'}</p>
              </div>
            )}

            {error && <p className="error-box" role="alert"><CircleAlert size={18} />{error}</p>}
          </section>

          <aside className="side-stack" aria-label="Aide à l’import">
            <section className="glass-card demo-card" aria-labelledby="demo-title">
              <div className="card-heading">
                <span className="section-icon violet"><Boxes size={19} /></span>
                <h2 id="demo-title">Exemples</h2>
              </div>
              <button type="button" className="example-button" disabled={loading}
                onClick={() => demo('ecommerce', 'ecommerce-monolith.zip')}>
                <span className="example-label">
                  <strong>Monolithe e-commerce</strong>
                  <span>Catalogue, commandes, stock et facturation</span>
                </span>
                <ArrowRight size={17} />
              </button>
              <button type="button" className="example-button" disabled={loading} onClick={() => demo('java', 'Pricing.java')}>
                <span className="example-label">
                  <strong>Fichier Java seul</strong>
                  <span>Classes et méthodes de tarification</span>
                </span>
                <ArrowRight size={17} />
              </button>
              {!loading && <a className="demo-archi" href="?demo=archi">Présenter avec Archi <ArrowRight size={15}/></a>}
            </section>

            <section className="glass-card scope-card" aria-labelledby="scope-title">
              <div className="card-heading">
                <span className="section-icon cyan"><ScanLine size={19} /></span>
                <h2 id="scope-title">Périmètre de l’analyse</h2>
              </div>
              <ul>
                <li><Layers3 size={16} /> Packages, classes et méthodes</li>
                <li><Workflow size={16} /> Appels résolus et références source</li>
                <li><Info size={16} /> Limites liées aux sources fournies</li>
              </ul>
            </section>
          </aside>
        </div>
        {report && <Results key={job?.id} report={report} cached={progress?.cacheHit ?? false} />}
        {report && graph && <button className="primary-button next-step" onClick={() => setStep(1)}>Voir le rayon X <ArrowRight size={17} /></button>}
        </> : <section className="architecture-view">
          <div className="intro"><h1>{step === 1 ? 'Rayon X' : step === 2 ? 'Proposition de découpage' : step === 3 ? 'Séparation' : step === 4 ? 'Métriques' : 'Exporter le projet'}</h1>
            <p>{step === 1 ? 'Explorez les types et leurs relations dans le code analysé.' : step === 2 ? 'Un découpage expliqué par les responsabilités, la cohésion structurelle et le couplage.' : step === 3 ? 'Déplacez les classes entre services.' : step === 4 ? 'Comparez les valeurs calculées à partir des dépendances observées.' : 'Préparez les projets et le rapport de migration.'}</p></div>
          {error && <p className="error-box" role="alert">{error}</p>}
          {step === 2 && options && <><div className="recommendation-panel"><span>POURQUOI CE DÉCOUPAGE ?</span><p>{options.justification}</p><details><summary>Comprendre les formules et leurs limites</summary><p>{options.rubric} Les valeurs reposent sur les relations détectées par l’analyse statique.</p></details></div>
          <div className="proposal-grid">{options.proposals.map(option => <article className={'glass-card proposal-card single-proposal' + (proposal === option.id ? ' proposal-selected' : '')} key={option.id}>
            <div className="proposal-principle">
            <div className="proposal-top"><span className="proposal-letter"><Boxes size={20}/></span><span className="proposal-candidate-label">Hypothèse à valider</span></div>
            <h2>{option.title}</h2><p>{option.method}</p>
            <ProposalAssessment proposal={option}/>
            </div><div className="proposal-boundaries">
            <h3>Services proposés <small>{option.services.length}</small></h3>
            <ul className="service-list">{option.services.map(service => <li key={service.id}><details>
              <summary><i style={{background:serviceColor(service.id)}} /><span>{service.name}</span><small>{service.types.length} {service.types.length === 1 ? 'type' : 'types'}</small></summary>
              <p>{service.endpoints} routes HTTP · {service.entities} entités JPA
                {service.types.map(id => <code title={nodeMap.get(id)?.detail} key={id}>{nodeMap.get(id)?.label}</code>)}</p>
            </details></li>)}</ul>
            <div className="proposal-stats proposal-risk-stats">{['calls', 'cycles', 'shared'].map(id => { const metric = option.metrics.metrics.find(item => item.id === id); return metric && <span key={id}><small>{metric.name}</small><b>{asNumber(metric.value)}</b></span> })}</div>
            <details><summary>Appels et entités à vérifier</summary>
              <div className="evidence-links">{option.metrics.metrics.filter(m => ['calls','shared'].includes(m.id)).flatMap(m => m.contributors.map((item, index) =>
                <button key={m.id + index} onClick={() => { const node = nodeMap.get(item.nodeId); if (!node) return
                  setSelected({...node, source: item.source}); setFocusTick(tick => tick + 1); setView3d(false); setStep(1); setShowSource(true)
                  window.setTimeout(() => document.querySelector('.selected-node')?.scrollIntoView({block:'start'}), 120) }}>
                  {m.id === 'shared' ? 'Entité · ' + nodeMap.get(item.nodeId)?.label : item.label}
                  <code>{item.source.file.split('/').pop()} · L{item.source.startLine}</code>
                </button>))}
                {!option.metrics.metrics.some(m => ['calls','shared'].includes(m.id) && m.contributors.length) && <p>Aucun cas détecté dans les relations résolues.</p>}
              </div>
            </details>
            <details><summary>Avantages, limites et risques</summary><h3>Atouts</h3><p>{option.advantages.join(' ')}</p><h3>Points à vérifier</h3><ul className="risk-list">{[...option.disadvantages, ...option.risks].map((risk, index) => <li key={index}>{risk}</li>)}</ul></details>
            <button className="primary-button" onClick={() => chooseProposal(option.id)}>Visualiser le découpage <ArrowRight size={15}/></button>
            </div>
          </article>)}</div>
          {graph && scenario && <div className="proposal-preview" ref={preview}><div className="preview-title"><div><h2>Architecture proposée · {options.proposals.find(p => p.id === proposal)?.title}</h2><p>Suivez les mêmes types du monolithe vers leurs services candidats.</p></div></div>
          <Suspense fallback={<p>Chargement du graphe…</p>}><GraphView analysisId={job?.id} graph={graph} scenario={scenario} split replay={replay} focus={selected?.id ?? null} focusTick={focusTick} failed={[]} onSelect={setSelected} onMove={moveType} /></Suspense></div>}
          </>}
          {(step === 1 || step === 3) && graph && <><div className="view-switch"><button className={!view3d ? 'active' : ''} onClick={() => setView3d(false)}>Vue 2D</button><button className={view3d ? 'active' : ''} onClick={() => setView3d(true)}>Vue 3D</button></div>
            <Suspense fallback={<p>Chargement du graphe…</p>}>{view3d ? <Graph3D graph={graph} scenario={scenario} split={step === 3} onSelect={setSelected} /> : <GraphView graph={graph} scenario={scenario} split={step === 3}
            analysisId={job?.id} replay={replay} focus={selected?.id ?? null} focusTick={focusTick} failed={failedServices} onSelect={setSelected}
            extracted={step === 3 && migrationStage !== null ? scenario?.stages[migrationStage]?.extracted : undefined}
            onMove={moveType} />}</Suspense>
            {selected && <div className="glass-card selected-node"><strong>{selected.detail}</strong>{selected.source && <><code>{location(selected.source)}</code><button className="secondary-button" onClick={() => setShowSource(value => !value)}>{showSource ? 'Masquer le code' : 'Voir le code'}</button></>}
              {selected.cyclic && <span>Dépendance cyclique</span>}{selected.concentrated && <span>Classe à examiner</span>}
              {step === 3 && scenario && (selected.kind === 'CLASS' || selected.kind === 'ENTITY') && <label>Déplacer vers
                <select value={scenario.assignment[selected.id] ?? ''} onChange={event => moveType(selected.id,event.target.value)}>
                  {scenario.services.map(service => <option value={service.id} key={service.id}>{service.name}</option>)}
                </select></label>}</div>}
            {showSource && selected?.source && job && <Suspense fallback={<p>Chargement du code…</p>}><SourceViewer analysisId={job.id} source={selected.source} /></Suspense>}
            {step === 3 && scenario && <div className="simulation-controls"><button className="secondary-button" onClick={() => setReplay(value => value + 1)}>Rejouer la séparation</button>
              <div><label htmlFor="failure-choice">Simuler une panne</label>
                <select id="failure-choice" value={failureChoice} onChange={event => setFailureChoice(event.target.value)}><option value="">Choisir un service</option>
                  {scenario.services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select>
                <button className="secondary-button" disabled={!failureChoice} onClick={() => void simulateFailure()}>Simuler</button>
                {failedServices.length > 0 && <button onClick={clearFailure}>Réinitialiser</button>}</div>
              {failedServices.length > 0 && <p>Services potentiellement touchés selon les appels statiques : {failedServices.map(id => scenario.services.find(service => service.id === id)?.name ?? id).join(', ')}.</p>}
              <label htmlFor="migration-stage">Migration progressive</label>
              <input id="migration-stage" type="range" min={0} max={scenario.stages.length - 1} value={migrationStage ?? scenario.stages.length - 1}
                onChange={event => setMigrationStage(Number(event.target.value))} />
              <p>{scenario.stages[migrationStage ?? scenario.stages.length - 1]?.title} · {scenario.stages[migrationStage ?? scenario.stages.length - 1]?.task}</p>
              {migrationStage !== null && <button onClick={() => setMigrationStage(null)}>Afficher l’architecture cible</button>}
            </div>}
          </>}
          {step === 4 && scenario && <><Suspense fallback={<p>Chargement du graphique…</p>}><MetricChart before={scenario.metrics.before.metrics} after={scenario.metrics.after.metrics} /></Suspense><div className="metric-grid">{scenario.metrics.after.metrics.map(metric => {
            const before = scenario.metrics.before.metrics.find(item => item.id === metric.id)
            return <details className="glass-card metric-card" key={metric.id}><summary><strong>{metric.name}</strong><span>{asNumber(before?.value ?? null)} → {asNumber(metric.value)}</span></summary>
              <p>{metric.description}</p><ul>{metric.contributors.map((item, index) => <li key={index}><button onClick={() => { setSelected(graph?.nodes.find(node => node.id === item.nodeId) ?? null); setStep(3) }}>{item.label}</button> <code>{location(item.source)}</code></li>)}</ul></details>
          })}</div></>}
          {step === 5 && scenario && job && <Suspense fallback={<p>Chargement…</p>}><ExportPanel analysisId={job.id} proposal={proposal} moves={moves} scenario={scenario}/></Suspense>}
          <div className="navigation"><button className="secondary-button" onClick={() => setStep(step - 1)}>Retour</button>
            {step < 5 && <button className="primary-button" disabled={step >= 2 && !scenario} onClick={() => {setSelected(null); setShowSource(false); setStep(step + 1); window.scrollTo({top:0})}}>Continuer <ArrowRight size={17} /></button>}</div>
        </section>}
      </main>
      {job && graph && options && <Suspense fallback={null}><Archi key={job.id} initialOpen={presenting} analysisId={job.id} graph={graph} scenario={scenario}
        proposal={proposal} moves={moves} selected={selected} onNavigate={target => {
          setStep(target)
          setSelected(null)
          setView3d(false)
          setShowSource(false)
          window.scrollTo({top:0})
        }} onAction={action => {
          setView3d(false)
          setShowSource(false)
          window.scrollTo({top:0})
          if (action.kind === 'REPLAY') { clearFailure(); setSelected(null); setMigrationStage(null); setStep(3); setReplay(value => value + 1) }
          if (action.nodeId) { const node = graph.nodes.find(item => item.id === action.nodeId); if (node) { setSelected(node); setStep(1); setFocusTick(value => value + 1) } }
        }} /></Suspense>}
    </div>
  )
}

function errorMessage(failure: unknown) {
  if (failure instanceof TypeError) return 'La connexion au serveur a échoué. Réessayez dans un instant.'
  if (failure instanceof Error) return failure.message
  return 'Une erreur est survenue pendant l’analyse.'
}

function Results({ report, cached }: { report: Report; cached: boolean }) {
  const [visibleTypes, setVisibleTypes] = useState(20)
  const [visibleDiagnostics, setVisibleDiagnostics] = useState(12)
  const counts = [
    [report.parsedFiles + ' / ' + report.sourceFiles, 'Fichiers analysés'],
    [report.typeCount, 'Types déclarés'],
    [report.methodCount, 'Méthodes'],
    [report.resolvedCalls, 'Appels résolus'],
    [report.unresolvedCalls, 'Appels non résolus'],
  ]

  return (
    <section className="glass-card report" aria-labelledby="report-title">
      <div className="card-heading">
        <span className="section-icon cyan"><Check size={20} /></span>
        <h2 id="report-title">Résultat de l’analyse</h2>
        {cached && <span className="cache-label">Rapport réutilisé</span>}
      </div>
      <dl className="count-grid">
        {counts.map(([count, label]) => (
          <div key={label}><dt>{label}</dt><dd>{count}</dd></div>
        ))}
      </dl>
      <div className="limitations">
        <h3>Limites et vérifications</h3>
        <ul>{report.limitations.map((text) => <li key={text}>{text}</li>)}</ul>
        {report.mavenDescriptors.length > 0 && (
          <details className="descriptor-list">
            <summary>Fichiers pom.xml détectés ({report.mavenDescriptors.length})</summary>
            <ul>{report.mavenDescriptors.map((path) => <li key={path}><code>{path}</code></li>)}</ul>
          </details>
        )}
      </div>
      {report.diagnostics.length > 0 && (
        <div className="diagnostics">
          <h3>Diagnostics de lecture ({report.diagnostics.length})</h3>
          <ul>
            {report.diagnostics.slice(0, visibleDiagnostics).map((diagnostic, index) => (
              <li key={location(diagnostic.source) + index}>
                <code>{location(diagnostic.source)}</code> · {diagnostic.detail}
              </li>
            ))}
          </ul>
          {visibleDiagnostics < report.diagnostics.length && (
            <button className="more-button" onClick={() => setVisibleDiagnostics(visibleDiagnostics + 12)}>
              Afficher plus de diagnostics
            </button>
          )}
        </div>
      )}
      {report.types.length > 0 && (
        <div className="declarations">
          <h3>Types et méthodes</h3>
          {report.types.slice(0, visibleTypes).map((type) => (
            <details key={type.id} className="type-row">
              <summary>
                <span>{type.qualifiedName} <small>{TYPE_LABELS[type.kind] ?? 'Type'}</small></span>
                <code>{location(type.source)}</code>
              </summary>
              {type.methods.length === 0 ? <p>Aucune méthode déclarée dans ce type.</p> : (
                <ul>
                  {type.methods.map((method) => (
                    <li key={method.signature + method.source.startLine}>
                      <span>{method.signature}{method.kind === 'CONSTRUCTOR' && <small>Constructeur</small>}</span>
                      <code>{location(method.source)}</code>
                      {method.calls.length > 0 && (
                        <details className="calls">
                          <summary>Appels ({method.calls.length})</summary>
                          <ul>
                            {method.calls.map((call, index) => (
                              <li key={call.source.startLine + ':' + index}>
                                {call.target ?? call.name + ' · cible non résolue'} <code>Ligne {call.source.startLine}</code>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </details>
          ))}
          {visibleTypes < report.types.length && (
            <button className="more-button" onClick={() => setVisibleTypes(visibleTypes + 20)}>
              Afficher plus de types
            </button>
          )}
        </div>
      )}
    </section>
  )
}
