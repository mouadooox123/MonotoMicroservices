import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Bot, ChevronLeft, ChevronRight, CircleStop, FileCode2, GraduationCap, MessagesSquare, Mic2, Pause, Play, RotateCcw, Scale, Send, Sparkles, X, ZoomIn } from 'lucide-react'
import { responseBody } from './analysis'
import type { SourceRange } from './analysis'
import { asNumber, isType, postJson } from './architecture'
import type { CodeGraph, CodeNode, Reply, Scenario, UiAction } from './architecture'
import './archi.css'

const SourceViewer = lazy(() => import('./SourceViewer'))
const modes = [
  ['CHAT', 'Discussion', MessagesSquare], ['DEFENSE', 'Soutenance', GraduationCap], ['DEBATE', 'Débat', Scale],
] as const
type Mode = typeof modes[number][0]
interface Message { role: 'user' | 'assistant'; text: string; reply?: Reply; fallback?: boolean }
interface Props {
  initialOpen: boolean
  analysisId: string
  graph: CodeGraph
  scenario: Scenario | null
  proposal: string
  moves: Record<string, string>
  selected: CodeNode | null
  onAction: (action: UiAction) => void
  onNavigate: (step: number) => void
}

function EvidenceDialog({ source, analysisId, close }: {source: SourceRange; analysisId: string; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog className="archi-source" ref={dialog} onClose={close} aria-label="Source citée">
    <button autoFocus onClick={() => dialog.current?.close()} aria-label="Fermer la source"><X size={19}/></button>
    <Suspense fallback={<p>Chargement de la source…</p>}><SourceViewer source={source} analysisId={analysisId}/></Suspense>
  </dialog>
}

export default function Archi({ initialOpen, analysisId, graph, scenario, proposal, moves, selected, onAction, onNavigate }: Props) {
  const [open, setOpen] = useState(initialOpen)
  const [status, setStatus] = useState<{configured:boolean; message:string} | null>(null)
  const [local, setLocal] = useState(true)
  const [mode, setMode] = useState<Mode>('CHAT')
  const [text, setText] = useState('')
  const [threads, setThreads] = useState<Record<Mode, Message[]>>({ CHAT: [], DEFENSE: [], DEBATE: [] })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [source, setSource] = useState<SourceRange | null>(null)
  const [tour, setTour] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [voice, setVoice] = useState(true)
  const request = useRef<AbortController | null>(null)
  const feed = useRef<HTMLDivElement>(null)
  const root = '/api/analyses/' + analysisId
  const messages = threads[mode]
  const last = messages.at(-1)?.reply
  const defense = last?.defense
  const canAnswer = mode !== 'DEFENSE' || !!defense?.awaitingAnswer
  const activeNode = graph.nodes.find(n => n.id === last?.subject) ?? selected
  const types = graph.nodes.filter(isType)
  const endpointCount = graph.nodes.filter(n => n.kind === 'ENDPOINT').length
  const example = types.find(n => n.cyclic) ?? types[0]
  const zoomTarget = activeNode ?? example
  const prompts = mode === 'CHAT'
    ? ['Résume ce projet pour mon jury', 'Quels cycles faut-il corriger ?', 'Explique la proposition',
      ...(zoomTarget ? ['Zoome sur ' + zoomTarget.label] : [])]
    : ['Explique la proposition', 'Défends ce découpage', 'Quels risques restent à traiter ?', 'Comment le score est-il calculé ?']
  const context = proposal + JSON.stringify(moves)
  useEffect(() => {
    const controller = new AbortController()
    fetch(root + '/archi/status', {signal:controller.signal}).then(responseBody<{configured:boolean; message:string}>)
      .then(result => {setStatus(result); setLocal(!result.configured)})
      .catch(() => { if (!controller.signal.aborted) setError('Impossible de vérifier le mode IA. L’analyse locale reste accessible.') })
    return () => controller.abort()
  }, [root])
  useEffect(() => {
    setThreads({ CHAT: [], DEFENSE: [], DEBATE: [] })
    setPending(false)
    setText('')
    setError('')
    setTour(null)
    return () => {request.current?.abort(); request.current = null}
  }, [context])
  useEffect(() => {
    if (!open || !feed.current) return
    const area = feed.current
    const bubble = area.lastElementChild
    if (bubble instanceof HTMLElement && bubble.clientHeight > area.clientHeight - 30) area.scrollTop = bubble.offsetTop - 12
    else area.scrollTop = area.scrollHeight
  }, [open, messages, pending, mode, tour])

  function cancelRequest() {
    request.current?.abort()
    request.current = null
    setPending(false)
  }
  function reset() {
    cancelRequest()
    setError('')
    setText('')
    setThreads(prev => ({...prev, [mode]: []}))
  }

  async function send(value: string, round?: number) {
    const question = value.trim()
    if (!question || pending || request.current) return
    const asking = mode === 'DEFENSE' && round !== undefined
    const controller = new AbortController()
    request.current = controller
    setText('')
    setError('')
    setPending(true)
    const next: Message[] = asking ? messages : [...messages, {role:'user', text:question}]
    setThreads(previous => ({...previous, [mode]:next}))
    const timeout = window.setTimeout(() => controller.abort(), 65_000)
    try {
      const response = await fetch(root + '/archi/chat', postJson({
        message: question, mode, history: messages.slice(-4).map(m => m.role + ': ' + m.text).join('\n').slice(-4000),
        selectedNode: activeNode?.id ?? null, proposal: proposal || null, moves, local,
        defenseIndex: round ?? defense?.index ?? 0, answering: mode === 'DEFENSE' && !asking,
      }, controller.signal))
      const reply = await responseBody<Reply>(response)
      if (request.current !== controller) return
      setThreads(previous => ({...previous, [mode]: [...next, {role:'assistant',text:reply.text,reply,
        fallback:!local && !reply.provider && !asking}]}))
      for (const action of reply.actions) {
        if (action.kind === 'REPLAY' || (action.nodeId && graph.nodes.some(n => n.id === action.nodeId))) onAction(action)
      }
    } catch (failure) {
      if (request.current !== controller) return
      setThreads(previous => ({...previous, [mode]: messages}))
      if (!asking) setText(question)
      setError(controller.signal.aborted ? 'Le délai est dépassé. Réessayez en mode local.' : failure instanceof Error ? failure.message : 'La requête a échoué.')
    } finally {
      window.clearTimeout(timeout)
      if (request.current === controller) {request.current = null; setPending(false)}
    }
  }

  const route = graph.nodes.find(n => n.kind === 'ENDPOINT')
  const loop = graph.cycles[0]?.map(id => graph.nodes.find(n => n.id === id)?.label).slice(0, 4).join(', ')
  const calls = scenario?.metrics.after.metrics.find(m => m.id === 'calls')?.value
  const stops = [
    {title:'Lire le monolithe', step:1, line:'Le projet analysé contient ' + types.length + ' types Java et ' + endpointCount + ' routes HTTP. '
      + (route ? 'Prenons ' + route.label + ' comme point d’entrée. La route est déclarée dans ' + route.detail + '.' : 'Les sources fournies ne montrent aucune route HTTP. Il faudra vérifier les autres modules et la configuration.')},
    {title:'Repérer le couplage', step:1, node: graph.cycles[0]?.[0] ?? example?.id,
      line: loop ? 'Regardons le groupe cyclique qui inclut ' + loop + '. Une dépendance revient vers son point de départ. Avant de séparer ces responsabilités, il faut identifier la décision métier qui provoque ce retour.'
        : 'Aucun cycle entre types n’est visible ici. La résolution statique ne couvre pas toutes les bibliothèques ni les appels dynamiques. Pour confirmer les dépendances, il faut aussi examiner les traces en exécution.'},
    {title:'Comprendre les frontières', step:2, line:'Une proposition suit les packages métier ou les familles de noms récurrentes. La cohésion structurelle représente les relations internes. Le couplage représente les relations qui traversent les frontières. Ces deux parts se complètent. Leur calcul décrit les liens observés, et les responsabilités métier restent à valider.'},
    {title:'Séparer les services', step:3, line:'Le découpage contient ' + (scenario?.services.length ?? 0) + ' services candidats. '
      + (scenario?.services.slice(0, 4).map(s => s.name).join(', ') ?? '') + '. Chaque couleur correspond à un service. Les déplacements illustrent une hypothèse de découpage à valider avec les responsables du projet.'},
    {title:'Vérifier avant de migrer', step:4, line:'Le scénario présente ' + asNumber(calls ?? null) + ' sites d’appel entre services. On compte des emplacements dans le code, pas le trafic réel. Il faut encore vérifier les contrats, la cohérence des données, les transactions et les tests avant tout déploiement.'},
  ]
  const stop = tour === null ? null : stops[tour]
  function visit(index: number | null) {
    setPaused(false)
    setTour(index)
    if (index === null) return
    const next = stops[index]
    if (next.step === 3) onAction({kind:'REPLAY', nodeId:null})
    else if (next.node) onAction({kind:'ZOOM', nodeId:next.node})
    else onNavigate(next.step)
  }
  const advance = useRef(visit)
  useEffect(() => { advance.current = visit })
  useEffect(() => {
    if (tour === null || paused || !stop) return
    const timer = window.setTimeout(() => advance.current(tour === 4 ? null : tour + 1), 24_000)
    return () => clearTimeout(timer)
  }, [tour, paused, stop?.line])
  useEffect(() => {
    if (!stop || !voice || paused || !('speechSynthesis' in window)) return
    const utterance = new SpeechSynthesisUtterance(stop.line)
    utterance.lang = 'fr-FR'
    window.speechSynthesis.speak(utterance)
    return () => window.speechSynthesis.cancel()
  }, [stop?.line, paused, voice])
  function close() {
    visit(null)
    setOpen(false)
  }

  return <div className="archi-container">
    {open && <aside className="archi-panel" aria-label="Assistant Archi" onKeyDown={event => {
      if (event.key === 'Escape' && !source) close()
    }}>
      <div className="archi-head">
        <div className="archi-avatar"><Bot size={23}/></div>
        <div><strong>Archi</strong><span>{local ? 'Analyse locale · sans IA générative' : 'IA générative · Spring AI'}</span></div>
        {status?.configured && <button className="archi-engine" disabled={pending} onClick={() => {reset(); setLocal(!local)}}>{local ? 'Activer l’IA' : 'Mode local'}</button>}
        {!stop && <button aria-label="Effacer la conversation" title="Effacer la conversation" onClick={reset}><RotateCcw size={16}/></button>}
        <button aria-label="Fermer Archi" onClick={close}><X size={20}/></button>
      </div>
      {stop && tour !== null ? <section className="archi-narrative">
        <div className="archi-track">{stops.map((s,i) => <button key={s.title} aria-label={s.title} className={i <= tour ? 'played' : ''} onClick={() => visit(i)}/>)}</div>
        <div className="archi-kicker">VISITE GUIDÉE · {tour + 1} / {stops.length}</div>
        <h2>{stop.title}</h2><p>{stop.line}</p>
        <div className="archi-playback">
          <button aria-label="Étape précédente" disabled={!tour} onClick={() => visit(tour - 1)}><ChevronLeft size={20}/></button>
          <button aria-label={paused ? 'Reprendre' : 'Pause'} onClick={() => setPaused(!paused)}>{paused ? <Play size={18}/> : <Pause size={18}/>}</button>
          <button aria-label="Étape suivante" disabled={tour === stops.length - 1} onClick={() => visit(tour + 1)}><ChevronRight size={20}/></button>
          {'speechSynthesis' in window && <button onClick={() => setVoice(!voice)}><Mic2 size={15}/>{voice ? 'Voix activée' : 'Voix coupée'}</button>}
        </div>
        <button className="archi-link" onClick={() => visit(null)}><CircleStop size={16}/> Quitter la visite</button>
      </section> : <>
      <div className="archi-modes" aria-label="Mode de discussion">
        {modes.map(([value,label,Icon]) =>
          <button key={value} disabled={pending} aria-pressed={mode === value} onClick={() => {if (mode !== value) {setMode(value); setText(''); setError('')}}}><Icon size={14}/>{label}</button>)}
      </div>
      <div className="archi-messages" ref={feed} role="log" aria-label="Conversation" aria-live="polite">
        {!messages.length && !pending && <div className="archi-welcome">
          <span className="archi-kicker"><Sparkles size={14}/> {types.length} TYPE{types.length !== 1 && 'S'} · {endpointCount} ROUTE{endpointCount !== 1 && 'S'} · {graph.cycles.length} {graph.cycles.length === 1 ? 'GROUPE CYCLIQUE' : 'GROUPES CYCLIQUES'}</span>
          <h2>{mode === 'CHAT' ? 'Explorons votre projet' : mode === 'DEFENSE' ? 'Face au jury' : 'Défendre un découpage'}</h2>
          <p>{mode === 'CHAT' ? 'Interrogez le graphe, puis ouvrez les lignes qui justifient la réponse.' : mode === 'DEFENSE' ?
            'Répondez avec vos mots. Archi vous donnera les notions à préciser et une réponse attendue.' :
            'Examinez les atouts et les risques du découpage à partir du code, de la cohésion structurelle et du couplage.'}</p>
          {mode === 'DEFENSE' ? <button className="archi-start" onClick={() => void send('Commencer la soutenance', 0)}>Commencer la soutenance <ArrowRight size={16}/></button>
            : prompts.map(prompt => <button key={prompt} onClick={() => void send(prompt)}>{prompt}<ArrowRight size={15}/></button>)}
        </div>}
        {messages.map((message,index) => {
          const reply = message.reply
          const target = graph.nodes.find(node => node.id === reply?.subject)
          return <article key={index} className={'archi-message ' + message.role}>
            {reply && <div className="archi-meta"><Bot size={15}/> Archi
              <span>{reply.defense?.awaitingAnswer ? 'Question ' + (reply.defense.index + 1) + ' / ' + reply.defense.total
                : reply.provider ? 'IA · sources' : 'Analyse locale'}</span></div>}
            <p>{message.text}</p>
            {message.fallback && <small>Réponse locale · le modèle n’a pas fourni de réponse vérifiable.</small>}
            {reply?.truncated && <small>Index partiel · certains extraits ont été tronqués ou omis.</small>}
            {reply && reply.citations.length > 0 && <div className="archi-citations">
              <div><BookOpen size={13}/> Sources consultées</div>
              {reply.citations.map(citation => {
                const ref = citation.source
                return <button key={citation.label} title={citation.label} onClick={() => setSource(ref)}>
                  <FileCode2 size={13}/>{ref.file.split('/').pop()} · L{ref.startLine}{ref.endLine !== ref.startLine && '–' + ref.endLine}
                </button>
              })}
            </div>}
            {target && <button className="archi-link" onClick={() => onAction({kind:'ZOOM',nodeId:target.id})}><ZoomIn size={14}/> Voir {target.label}</button>}
          </article>
        })}
        {pending && <p className="archi-thinking" role="status"><span/> Consultation des sources…</p>}
      </div>
      {error && <p className="archi-error" role="alert">{error}</p>}
      {defense && !defense.awaitingAnswer && !pending && <button className="archi-next" onClick={() => {
        if (defense.index + 1 < defense.total) void send('Question suivante', defense.index + 1)
        else reset()
      }}>{defense.index + 1 < defense.total ? 'Question suivante' : 'Recommencer la soutenance'} <ArrowRight size={16}/></button>}
      {local && mode === 'DEFENSE' && defense && <p className="archi-disclosure">En local, les notions sont repérées par mots-clés. La correction sert de guide.</p>}
      {!local && !messages.length && <p className="archi-disclosure">{status?.message}</p>}
      {mode === 'CHAT' && messages.length > 0 && !pending && <div className="archi-followups">
        <button onClick={() => void send('Rejoue la séparation')}>Rejouer la séparation</button>
        <button onClick={() => void send('Quels sont les risques ?')}>Voir les risques</button>
      </div>}
      <div className="archi-tour"><button disabled={!scenario || pending} onClick={() => visit(0)}><Play size={13}/> Visite guidée · 2 min</button>
        {activeNode && <span title={activeNode.label}>{activeNode.label}</span>}</div>
      {canAnswer && <form className="archi-form" onSubmit={event => {event.preventDefault(); void send(text)}}>
        <textarea aria-label="Votre question à Archi" value={text} rows={2} maxLength={2000} onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {event.preventDefault(); void send(text)}
          }}
          placeholder={mode === 'DEFENSE' ? 'Votre réponse au jury…' : mode === 'DEBATE' ? 'Quelle proposition voulez-vous défendre ?' : 'Posez votre question sur le projet…'} />
        <button aria-label="Envoyer" disabled={pending || !text.trim()}><Send size={18}/></button>
      </form>}
      </>}
    </aside>}
    {!open && <button className="archi-launcher" onClick={() => setOpen(true)} aria-expanded={open}><Bot size={21}/> Archi</button>}
    {source && <EvidenceDialog analysisId={analysisId} source={source} close={() => setSource(null)}/>}
  </div>
}
