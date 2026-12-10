// Abas do arquivo: Histórico, Comparar (diff inline ou lado a lado) e Blame (calculado pelo histórico do arquivo).
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Avatar, Button, Code, Empty, ErrorBox, Loading, Select, cx, formatDate, useResizableColumns } from '@/components/ui'
import { DiffViewer } from '@/components/CodeEditor'
import { adoList, openExternal } from '@/lib/api'
import { commitVersion, repoKey, repoPath, shortHash, shortRef, versionToStr, type GitCommit, type Version } from '../repoApi'
import { useRefs } from '../repoParts'
import { fetchText } from './gitApi'

interface Scope {
  org: string
  project: string
  repo: string
  version: Version
  path: string
}

export function useHistory(s: Scope, top: number) {
  return useQuery({
    queryKey: repoKey(s.org, s.project, 'history', s.repo, versionToStr(s.version), s.path, top),
    queryFn: () =>
      adoList<GitCommit>({
        org: s.org,
        path: `${repoPath(s.project, s.repo)}/commits`,
        query: {
          'searchCriteria.itemPath': s.path,
          'searchCriteria.itemVersion.version': s.version.name,
          'searchCriteria.itemVersion.versionType': s.version.type,
          $top: top
        }
      })
  })
}

// ---------------------------------------------------------------- Histórico

export function HistoryTab({ scope, onCompare }: { scope: Scope; onCompare?: (commitId: string) => void }) {
  const [top, setTop] = useState(50)
  const rz = useResizableColumns('repos.files.history', [{ key: 'hash', width: 90 }, { key: 'message' }, { key: 'author', width: 200 }, { key: 'date', width: 140 }, { key: 'cmp', width: 90 }])
  const commits = useHistory(scope, top)
  return (
    <div className="scroll min-h-0 flex-1 overflow-auto p-4">
      {commits.isLoading ? (
        <Loading label="Carregando histórico…" />
      ) : commits.isError ? (
        <ErrorBox error={commits.error} onRetry={() => commits.refetch()} />
      ) : !commits.data || commits.data.length === 0 ? (
        <Empty title="Sem commits para este caminho" />
      ) : (
        <>
          <table className={cx('w-full border-collapse text-sm', rz.custom && '[&_td]:overflow-hidden')} style={rz.tableStyle}>
            <thead className="sticky top-0 z-[1] bg-surface">
              <tr className="border-b-2 border-rule-strong">
                <th data-col="hash" style={{ width: rz.width('hash') }} className="colhead relative h-8 overflow-visible px-2 text-left">Hash{rz.handle('hash')}</th>
                <th data-col="message" style={{ width: rz.width('message') }} className="colhead relative h-8 overflow-visible px-2 text-left">Mensagem{rz.handle('message')}</th>
                <th data-col="author" style={{ width: rz.width('author') }} className="colhead relative h-8 overflow-visible px-2 text-left">Autor{rz.handle('author')}</th>
                <th data-col="date" style={{ width: rz.width('date') }} className="colhead relative h-8 overflow-visible px-2 text-right">Data{rz.handle('date')}</th>
                {onCompare && <th data-col="cmp" style={{ width: rz.width('cmp') }} className="h-8 px-2" />}
              </tr>
            </thead>
            <tbody>
              {commits.data.map((c) => (
                <tr key={c.commitId} className="h-8 border-b border-border">
                  <td className="px-2">
                    <Code>{shortHash(c.commitId)}</Code>
                  </td>
                  <td className="truncate px-2" title={c.comment}>{c.comment.split('\n')[0]}</td>
                  <td className="px-2 whitespace-nowrap text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar name={c.author.name} size={18} />
                      {c.author.name}
                    </span>
                  </td>
                  <td className="narrow px-2 text-right text-[12px] whitespace-nowrap text-muted">{formatDate(c.author.date)}</td>
                  {onCompare && (
                    <td className="px-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => onCompare(c.commitId)}>
                        Comparar
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {commits.data.length >= top && (
            <div className="mt-3 flex justify-center">
              <Button size="sm" loading={commits.isFetching} onClick={() => setTop((t) => t + 50)}>
                Carregar mais
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Comparar

function toVersion(s: string): Version {
  const i = s.indexOf(':')
  return { type: s.slice(0, i) as Version['type'], name: s.slice(i + 1) }
}

function VersionPick({ label, value, onChange, commits, heads, tags }: { label: string; value: string; onChange: (v: string) => void; commits: GitCommit[]; heads: string[]; tags: string[] }) {
  const known = new Set<string>([...commits.map((c) => 'commit:' + c.commitId), ...heads.map((h) => 'branch:' + h), ...tags.map((t) => 'tag:' + t)])
  return (
    <label className="flex items-center gap-2 text-[12px] text-muted">
      {label}
      <Select className="h-7 w-72 text-[12px]" value={value} onChange={(e) => onChange(e.target.value)}>
        {!known.has(value) && <option value={value}>{toVersion(value).name}</option>}
        <optgroup label="Commits do arquivo">
          {commits.map((c) => (
            <option key={c.commitId} value={'commit:' + c.commitId}>
              {shortHash(c.commitId)} · {c.comment.split('\n')[0].slice(0, 50)}
            </option>
          ))}
        </optgroup>
        <optgroup label="Branches">
          {heads.map((h) => (
            <option key={h} value={'branch:' + h}>{h}</option>
          ))}
        </optgroup>
        {tags.length > 0 && (
          <optgroup label="Tags">
            {tags.map((t) => (
              <option key={t} value={'tag:' + t}>{t}</option>
            ))}
          </optgroup>
        )}
      </Select>
    </label>
  )
}

export function CompareTab({ scope, initialBase, binary }: { scope: Scope; initialBase?: string; binary?: boolean }) {
  const { org, project, repo, version, path } = scope
  const commits = useHistory(scope, 50)
  const heads = useRefs(org, project, repo, 'heads')
  const tags = useRefs(org, project, repo, 'tags')
  const [left, setLeft] = useState<string | null>(null)
  const [right, setRight] = useState<string>(versionToStr(version))
  const [side, setSide] = useState(true)

  useEffect(() => {
    if (initialBase) setLeft(initialBase)
  }, [initialBase])
  const list = commits.data ?? []
  const base = left ?? (list[1] ? 'commit:' + list[1].commitId : versionToStr(version))

  const texts = useQuery({
    queryKey: repoKey(org, project, 'compare', repo, path, base, right),
    enabled: !binary,
    queryFn: async () => {
      const [a, b] = await Promise.all([fetchText(org, project, repo, toVersion(base), path), fetchText(org, project, repo, toVersion(right), path)])
      return { a, b }
    }
  })
  if (binary) return <Empty title="Comparação indisponível">Arquivos binários não podem ser comparados em texto.</Empty>
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
        <VersionPick label="Base" value={base} onChange={setLeft} commits={list} heads={(heads.data ?? []).map((r) => shortRef(r.name))} tags={(tags.data ?? []).map((r) => shortRef(r.name))} />
        <VersionPick label="Comparar com" value={right} onChange={setRight} commits={list} heads={(heads.data ?? []).map((r) => shortRef(r.name))} tags={(tags.data ?? []).map((r) => shortRef(r.name))} />
        <div className="flex-1" />
        <Button size="sm" variant={side ? 'primary' : 'default'} onClick={() => setSide(true)}>Lado a lado</Button>
        <Button size="sm" variant={!side ? 'primary' : 'default'} onClick={() => setSide(false)}>Inline</Button>
      </div>
      <div className="min-h-0 flex-1">
        {texts.isLoading ? (
          <Loading label="Carregando versões…" />
        ) : texts.isError ? (
          <ErrorBox error={texts.error} onRetry={() => texts.refetch()} />
        ) : texts.data ? (
          <DiffViewer original={texts.data.a ?? ''} modified={texts.data.b ?? ''} path={path} sideBySide={side} />
        ) : null}
      </div>
      {texts.data && (texts.data.a === null || texts.data.b === null) && (
        <div className="border-t border-border px-4 py-1 text-[12px] text-muted">
          O arquivo não existe em {texts.data.a === null ? 'a base' : 'a versão comparada'}; exibido como vazio.
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Blame

/** Para cada linha de b, o índice da linha equivalente em a (ou -1). LCS com poda de prefixo e sufixo. */
export function matchLines(a: string[], b: string[]): number[] | null {
  const res = new Array<number>(b.length).fill(-1)
  let s = 0
  while (s < a.length && s < b.length && a[s] === b[s]) {
    res[s] = s
    s++
  }
  let ea = a.length
  let eb = b.length
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) {
    ea--
    eb--
    res[eb] = ea
  }
  const n = ea - s
  const m = eb - s
  if (n * m > 6_000_000) return null
  if (n > 0 && m > 0) {
    const w = m + 1
    const dp = new Uint16Array((n + 1) * w)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] = a[s + i] === b[s + j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (a[s + i] === b[s + j]) {
        res[s + j] = s + i
        i++
        j++
      } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) i++
      else j++
    }
  }
  return res
}

const BLAME_COMMITS = 40

interface BlameResult {
  lines: string[]
  owners: GitCommit[]
  /** Histórico cortado: linhas antigas foram atribuídas ao commit mais antigo analisado. */
  approx: boolean
}

async function computeBlame(s: Scope, commits: GitCommit[]): Promise<BlameResult | string> {
  const used = commits.slice(0, BLAME_COMMITS)
  const texts: (string | null)[] = new Array(used.length).fill(null)
  for (let i = 0; i < used.length; i += 6) {
    const batch = used.slice(i, i + 6)
    const got = await Promise.all(batch.map((c) => fetchText(s.org, s.project, s.repo, commitVersion(c.commitId), s.path)))
    got.forEach((t, k) => (texts[i + k] = t))
  }
  const top = texts[0]
  if (top === null || top === undefined) return 'Não foi possível ler o arquivo no commit mais recente.'
  const lines = top.split('\n')
  const owners: (GitCommit | null)[] = new Array(lines.length).fill(null)
  // pos[k]: linha, na versão i, da k-ésima linha final ainda sem dono
  let pending = lines.map((_, k) => k)
  let pos = lines.map((_, k) => k)
  for (let i = 0; i < used.length && pending.length > 0; i++) {
    const next = i + 1 < used.length ? texts[i + 1] : null
    if (next === null || next === undefined) {
      for (const k of pending) owners[k] = used[i]!
      pending = []
      break
    }
    const cur = (texts[i] ?? '').split('\n')
    const map = matchLines(next.split('\n'), cur)
    if (!map) return 'Arquivo grande demais para calcular o blame pelo histórico. Abra no portal.'
    const np: number[] = []
    const nk: number[] = []
    pending.forEach((k, idx) => {
      const m = map[pos[idx]!]!
      if (m === -1) owners[k] = used[i]!
      else {
        nk.push(k)
        np.push(m)
      }
    })
    pending = nk
    pos = np
  }
  const last = used[used.length - 1]!
  for (let k = 0; k < owners.length; k++) if (!owners[k]) owners[k] = last
  return { lines, owners: owners as GitCommit[], approx: commits.length > BLAME_COMMITS }
}

export function BlameTab({ scope, tip, binary, line, onLine, portalUrl }: { scope: Scope; tip: string; binary?: boolean; line: { from: number; to: number } | null; onLine: (n: number) => void; portalUrl: string }) {
  const commits = useHistory(scope, 100)
  const blame = useQuery({
    queryKey: repoKey(scope.org, scope.project, 'blame', scope.repo, versionToStr(scope.version), scope.path, tip),
    enabled: !binary && !!commits.data,
    queryFn: () => computeBlame(scope, commits.data ?? [])
  })
  if (binary) return <Empty title="Blame indisponível">Arquivos binários não têm blame por linha.</Empty>
  if (commits.isLoading || blame.isLoading) return <Loading label="Calculando blame pelo histórico…" />
  if (commits.isError) return <ErrorBox error={commits.error} onRetry={() => commits.refetch()} />
  if (blame.isError) return <ErrorBox error={blame.error} onRetry={() => blame.refetch()} />
  const d = blame.data
  if (!d) return null
  if (typeof d === 'string')
    return (
      <Empty title="Blame indisponível">
        <p className="mb-2">{d}</p>
        <a className="underline" href={portalUrl} onClick={(e) => { e.preventDefault(); openExternal(portalUrl) }}>Abrir no portal</a>
      </Empty>
    )
  return (
    <div className="scroll min-h-0 flex-1 overflow-auto">
      {d.approx && <div className="border-b border-border bg-surface-2 px-4 py-1 text-[12px] text-muted">Histórico longo: as linhas mais antigas aparecem no commit mais antigo analisado.</div>}
      <div className="font-mono text-[12.5px] leading-5">
        {d.lines.map((text, i) => {
          const c = d.owners[i]!
          const first = i === 0 || d.owners[i - 1]!.commitId !== c.commitId
          const hl = !!line && i + 1 >= line.from && i + 1 <= line.to
          return (
            <div key={i} id={'L' + (i + 1)} className={cx('flex border-b border-border/40', first && 'border-t border-t-border', hl && 'bg-zone-progress/20')}>
              <div className="flex w-[360px] shrink-0 items-center gap-2 overflow-hidden px-2 font-sans text-[12px]">
                {first ? (
                  <>
                    <Code>{shortHash(c.commitId)}</Code>
                    <span className="truncate text-muted" title={c.comment}>{c.author.name}</span>
                    <span className="ml-auto shrink-0 text-muted">{formatDate(c.author.date, 'dd/MM/yyyy')}</span>
                  </>
                ) : null}
              </div>
              <button type="button" className="w-12 shrink-0 select-none px-2 text-right text-muted hover:text-fg" onClick={() => onLine(i + 1)}>
                {i + 1}
              </button>
              <pre className="min-w-0 flex-1 whitespace-pre px-2">{text}</pre>
            </div>
          )
        })}
      </div>
    </div>
  )
}

