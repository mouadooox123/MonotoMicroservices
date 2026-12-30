import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Metric } from './architecture'
import { asNumber } from './architecture'

export default function MetricChart({ before, after }: { before: Metric[]; after: Metric[] }) {
  const [selectedId, setSelectedId] = useState(after[0]?.id ?? '')
  const metric = after.find(item => item.id === selectedId) ?? after[0]
  if (!metric) return null
  const previous = before.find(item => item.id === metric.id)?.value ?? null
  const data = [{ name: 'Avant', valeur: previous }, { name: 'Après', valeur: metric.value }]
  return <section className="glass-card metric-chart" aria-label="Comparaison des métriques">
    <div className="metric-chart-header"><div><h2>Avant / après</h2><p>Choisissez une mesure pour comparer les valeurs calculées.</p></div>
      <label>Mesure <select value={metric.id} onChange={event => setSelectedId(event.target.value)}>{after.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label></div>
    <p className="metric-chart-values">Avant <strong>{asNumber(previous)}</strong> <span>→</span> Après <strong>{asNumber(metric.value)}</strong></p>
    {previous !== null || metric.value !== null ? <div className="metric-chart-canvas"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
      <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name" stroke="#aebbd1" tickLine={false}/><YAxis stroke="#aebbd1" tickLine={false} width={48}/>
      <Tooltip contentStyle={{ background: '#111a2b', border: '1px solid #40516c', borderRadius: 8 }} formatter={value => typeof value === 'number' ? asNumber(value) : '—'}/>
      <Bar dataKey="valeur" fill="#22d3ee" radius={[6, 6, 0, 0]} maxBarSize={100} isAnimationActive={false}/>
    </BarChart></ResponsiveContainer></div> : <p>Aucune valeur disponible pour cette mesure.</p>}
    <p className="metric-chart-note">Les valeurs indisponibles sont signalées par « — ». Les métriques détaillées figurent ci-dessous.</p>
  </section>
}
