import type { Proposal } from './architecture'

const number = (value: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)

export default function ProposalAssessment({ proposal }: { proposal: Proposal }) {
  const { assessment: a, score } = proposal
  return <section className="proposal-assessment" aria-label="Calcul de l’indice structurel">
    <div className="proposal-score"><strong>{score === null ? '—' : number(score)}</strong><span>/ 100 · indice structurel</span></div>
    {a.limitation ? <p className="assessment-limit">{a.limitation}</p> : <>
      <div className="assessment-parts">
        <div><small>Cohésion structurelle</small><strong>{number(a.cohesion!)} %</strong><span>Liens qui restent dans un même service</span><code>100 × {a.internalRelations} / {a.totalRelations}</code></div>
        <div><small>Couplage entre services</small><strong>{number(a.coupling!)} %</strong><span>Liens qui traversent une frontière</span><code>100 × {a.externalRelations} / {a.totalRelations}</code></div>
      </div>
      <div className="assessment-bar" role="img" aria-label={number(a.cohesion!) + ' pour cent de relations internes, ' + number(a.coupling!) + ' pour cent de relations externes'}>
        <span style={{ width: a.cohesion! + '%' }}/><span style={{ width: a.coupling! + '%' }}/>
      </div>
    </>}
    <dl className="assessment-counts"><div><dt>Internes</dt><dd>{a.internalRelations}</dd></div><div><dt>Externes</dt><dd>{a.externalRelations}</dd></div><div><dt>Total</dt><dd>{a.totalRelations}</dd></div></dl>
    {score !== null && <div className="assessment-formula"><span>Calcul vérifiable</span><code>100 × {a.internalRelations} / {a.totalRelations} = {number(score)}</code></div>}
    <p className="assessment-caption">Cohésion et couplage sont ici deux parts complémentaires des liens observés. Le sens métier reste à valider.</p>
    <p className="assessment-caption">Les cycles et les entités partagées sont affichés séparément. Ils ne sont pas déduits de cet indice.</p>
  </section>
}
