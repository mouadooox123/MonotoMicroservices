import { useEffect, useState } from 'react'
import Editor, { loader, type OnMount } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/editor/editor.api.js'
import 'monaco-editor/languages/definitions/java/register.js'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import { responseBody } from './analysis'
import type { SourceRange } from './analysis'
import type { SourceFile } from './architecture'

// Bundle Monaco locally: reading uploaded code never depends on a third-party CDN.
globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() }
loader.config({ monaco })

export default function SourceViewer({ analysisId, source }: { analysisId: string; source: SourceRange }) {
  const [file, setFile] = useState<SourceFile | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setFile(null)
    setError('')
    fetch('/api/analyses/' + analysisId + '/source?path=' + encodeURIComponent(source.file), { signal: controller.signal })
      .then(responseBody<SourceFile>).then(setFile)
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Code indisponible.') })
    return () => controller.abort()
  }, [analysisId, source.file])
  const onMount: OnMount = editor => {
    editor.revealLineInCenter(source.startLine)
    editor.setSelection(new monaco.Range(source.startLine, 1, source.startLine, 1))
  }
  return <section className="glass-card source-viewer" aria-label="Code source sélectionné">
    <div className="source-heading"><strong>Code source</strong><code>{source.file}:{source.startLine}</code><span>Lecture seule</span></div>
    {error ? <p className="error-box">{error}</p> : file ? <Editor key={source.file + ':' + source.startLine} height="360px" language="java" theme="vs-dark" value={file.text} onMount={onMount}
      options={{ readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, fontSize: 13, wordWrap: 'on' }} /> : <p>Chargement du code…</p>}
  </section>
}
