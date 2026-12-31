import { useI18n } from '../i18n';

// DuckDB may list several unrelated bindings. Only suggest a single spelling
// that differs in case or common separators, never a guessed replacement.
function missingSqlColumn(message: string) {
  const match = /Binder Error:\s*Referenced column "([^"\r\n]+)" not found in FROM clause!/i.exec(message);
  if (!match) return null;
  const column = match[1];
  const bindings = /Candidate bindings:\s*("[^"\r\n]+"(?:,\s*"[^"\r\n]+")*)/i.exec(message)?.[1];
  const candidates = Array.from(bindings?.matchAll(/"([^"]+)"/g) ?? [], (item) => item[1]);

  const normalize = (name: string) => name.toLowerCase().replace(/[\s._-]+/g, '');
  const key = normalize(column);
  const similar = candidates.filter((name) => name !== column && key && normalize(name) === key);
  return { column, suggestion: similar.length === 1 ? similar[0] : undefined };
}

export function SqlQueryError({ message }: { message: string }) {
  const i18n = useI18n();
  const missing = missingSqlColumn(message);
  if (!missing) return <>{message}</>;

  return (
    <div className="min-w-0 wrap-anywhere">
      {missing.suggestion
        ? i18n('sqlCollection.suggestColumn', [missing.column, missing.suggestion])
        : i18n('sqlCollection.missingColumn', [missing.column])}
      <details className="mt-1 text-xs text-muted-foreground">
        <summary className="cursor-pointer">{i18n('sqlCollection.errorDetails')}</summary>
        <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap select-text">{message}</pre>
      </details>
    </div>
  );
}
