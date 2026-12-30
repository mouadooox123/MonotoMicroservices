"""Extract the existing deterministic core while preserving its original tests."""
from pathlib import Path
root = Path(__file__).resolve().parents[2]
main = [
    'analysis/AnalysisReport.java', 'analysis/JavaSourceAnalyzer.java', 'analysis/Workspace.java',
    'graph/CodeGraph.java', 'graph/GraphExtractor.java', 'metrics/MetricEngine.java',
    'proposals/ProposalEngine.java', 'ingestion/ArchiveReader.java', 'ingestion/SourceBundle.java',
    'ingestion/UploadKind.java', 'ingestion/InvalidUploadException.java', 'archi/ProjectGuide.java'
]
tests = ['analysis/JavaSourceAnalyzerTest.java', 'ingestion/ArchiveReaderTest.java', 'proposals/ProposalEngineTest.java']
for scope, paths in [('main', main), ('test', tests)]:
    for name in paths:
        src = root / f'backend/src/{scope}/java/fr/neonsplit' / name
        out = root / f'analysis-engine/src/{scope}/java/fr/neonsplit' / name
        text = src.read_text(encoding='utf-8')
        for line in ['import org.springframework.stereotype.Component;\n',
                     'import org.springframework.http.HttpStatus;\n',
                     'import org.springframework.web.server.ResponseStatusException;\n']:
            text = text.replace(line, '')
        text = text.replace('@Component\n', '')
        text = text.replace('ResponseStatusException badRequest', 'IllegalArgumentException badRequest')
        text = text.replace('new ResponseStatusException(HttpStatus.BAD_REQUEST, ', 'new IllegalArgumentException(')
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding='utf-8')
print('Extracted', len(main), 'core sources and', len(tests), 'existing test suites.')
