import { useEffect, useState } from 'react'
import { Download, FileArchive, FileCheck2 } from 'lucide-react'
import { responseBody } from './analysis'
import { postJson } from './architecture'
import type { ExportStatus, Scenario, Verification } from './architecture'

interface Props { analysisId: string; proposal: string; moves: Record<string, string>; scenario: Scenario }
const labels: Record<Verification['status'], string> = {
  QUEUED: 'En attente', RUNNING: 'Vérification en cours', COMPILES: 'Compile',
  DOES_NOT_COMPILE: 'Ne compile pas', UNVERIFIED: 'Non vérifié',
}

export default function ExportPanel({analysisId, proposal, moves, scenario}: Props) {
  const [status, setStatus] = useState<ExportStatus | null>(null)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const root = '/api/analyses/' + analysisId
  useEffect(() => { setStatus(null); setError('') }, [proposal, moves])
  useEffect(() => {
    if (!status || !['QUEUED','BUILDING'].includes(status.state)) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      fetch(root + '/exports/' + status.id, {signal:controller.signal})
        .then(responseBody<ExportStatus>).then(setStatus)
        .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Suivi interrompu.') })
    }, 1200)
    return () => {window.clearTimeout(timer); controller.abort()}
  }, [root, status])
  async function create() {
    setStarting(true)
    setError('')
    try {
      const response = await fetch(root + '/export', postJson({proposal,moves}))
      setStatus(await responseBody<ExportStatus>(response))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'La préparation a échoué.')
    } finally { setStarting(false) }
  }
  return <div className="export-layout">
    <section className="glass-card export-card"><div className="card-heading"><span className="section-icon cyan"><FileArchive size={19}/></span><h2>Préparer votre export</h2></div>
      <p>Le ZIP contient les projets candidats, la passerelle, les contrats OpenAPI et un rapport de migration avec les tâches à effectuer.</p>
      <ul><li><FileCheck2 size={16}/> {scenario.services.length} projets de services</li><li><FileCheck2 size={16}/> Contrats et passerelle à compléter</li>
        <li><FileCheck2 size={16}/> Inventaire des appels avec signatures, fichiers et lignes</li><li><FileCheck2 size={16}/> Rapport PDF et liste des vérifications</li></ul>
      <button className="primary-button" onClick={() => void create()} disabled={starting || status?.state === 'QUEUED' || status?.state === 'BUILDING'}>
        <Download size={17}/>{starting ? 'Préparation…' : status ? 'Générer à nouveau' : 'Générer le ZIP'}</button>
      {status && <p role="status" className="export-progress">{status.message}</p>}
      {error && <p className="error-box" role="alert">{error}</p>}
      {status?.state === 'READY' && <a className="primary-button export-download" href={root + '/exports/' + status.id + '/download'} download>Télécharger le ZIP <Download size={17}/></a>}
    </section>
    <section className="glass-card export-card"><div className="card-heading"><span className="section-icon violet"><FileCheck2 size={19}/></span><h2>Vérification des services</h2></div>
      <p>Compilation Java 25 dans le conteneur isolé, avec les dépendances préchargées.</p>
      <div className="verification-list">{scenario.services.map(service => {
        const result = status?.services.find(item => item.serviceId === service.id)
        return <details key={service.id}><summary><strong>{service.name}</strong><span className={'verification-' + (result?.status ?? 'UNVERIFIED')}>{labels[result?.status ?? 'UNVERIFIED']}</span></summary>
          <p>{result?.detail ?? 'La vérification sera disponible après génération.'}</p></details>
      })}</div>
    </section>
  </div>
}
