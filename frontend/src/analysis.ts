export type Stage = 'QUEUED' | 'VALIDATING' | 'PARSING' | 'RESOLVING' | 'SAVING' | 'COMPLETE' | 'FAILED'

export interface Progress {
  id: number
  stage: Stage
  percent: number
  message: string
  cacheHit: boolean
}

export interface SourceRange {
  file: string
  startLine: number
  endLine: number
}

interface MethodInfo {
  signature: string
  kind: 'METHOD' | 'CONSTRUCTOR'
  source: SourceRange
  calls: { name: string; target: string | null; targetTypeId: string | null; source: SourceRange }[]
}

export interface TypeInfo {
  id: string
  name: string
  qualifiedName: string
  kind: string
  packageName: string
  source: SourceRange
  methods: MethodInfo[]
}

export interface Report {
  sourceFiles: number
  parsedFiles: number
  typeCount: number
  methodCount: number
  resolvedCalls: number
  unresolvedCalls: number
  mavenDescriptors: string[]
  types: TypeInfo[]
  diagnostics: { source: SourceRange; detail: string }[]
  limitations: string[]
}

export interface AcceptedAnalysis {
  id: string
  eventsUrl: string
  resultUrl: string
}

export async function responseBody<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json()) as T
  }
  const body = await response.json().catch(() => null)
  throw new Error(body?.message ?? 'Le serveur est indisponible. Réessayez dans un instant.')
}

export function location(source: SourceRange) {
  const end = source.endLine === source.startLine ? '' : '–' + source.endLine
  return source.file + ':' + source.startLine + end
}
