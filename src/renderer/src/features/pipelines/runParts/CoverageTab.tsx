// Cobertura de código: resumo de _apis/test/codecoverage?buildId= e os artefatos de cobertura.
import { useQuery } from '@tanstack/react-query'
import { Empty, ErrorBox, Loading, Section } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useBuildArtifacts } from '../queries'
import { ArtifactTree } from './ArtifactTree'
import { pct, type Notice } from './util'

interface CoverageStat {
  label: string
  total: number
  covered: number
  position?: number
  isDeltaAvailable?: boolean
  delta?: number
}

interface CoverageData {
  buildFlavor?: string
  buildPlatform?: string
  coverageStats?: CoverageStat[]
}

export function useCoverage(org: string, project: string, buildId: number) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'coverage', buildId],
    enabled: !!org && !!project && !!buildId,
    queryFn: async () => {
      const r = await ado<{ coverageData?: CoverageData[] }>({
        org,
        path: `${seg(project)}/_apis/test/codecoverage`,
        query: { buildId },
        apiVersion: '7.1-preview.1'
      })
      return r?.coverageData ?? []
    }
  })
}

/** Percentual de linhas (ou o primeiro indicador) para o cartão do Resumo. */
export function coverageHeadline(data: CoverageData[] | undefined): { label: string; percent: number } | null {
  const stats = (data ?? []).flatMap((d) => d.coverageStats ?? [])
  if (!stats.length) return null
  const s = stats.find((x) => /line|linha/i.test(x.label)) ?? stats[0]!
  return { label: s.label, percent: pct(s.covered, s.total) }
}

export function CoverageTab({ org, project, buildId, onNote }: { org: string; project: string; buildId: number; onNote: (n: Notice) => void }) {
  const cov = useCoverage(org, project, buildId)
  const arts = useBuildArtifacts(org, project, buildId)
  const covArts = (arts.data ?? []).filter((a) => /cover/i.test(a.name))
  return (
    <div className="flex flex-col gap-4 p-6">
      <Section title="Resumo da cobertura">
        {cov.isLoading && <Loading label="Carregando cobertura…" />}
        {cov.isError && <ErrorBox error={cov.error} onRetry={() => cov.refetch()} />}
        {cov.data && cov.data.length === 0 && <Empty title="Sem dados de cobertura de código nesta execução" />}
        {cov.data?.map((d, i) => (
          <div key={i} className="border-b border-border last:border-b-0">
            <div className="px-3 pt-2 text-[12px] text-muted">
              {[d.buildPlatform, d.buildFlavor].filter(Boolean).join(' · ') || 'Cobertura'}
            </div>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-muted">
                  <th className="px-3 py-1 font-medium">Indicador</th>
                  <th className="px-3 py-1 text-right font-medium">Cobertos</th>
                  <th className="px-3 py-1 text-right font-medium">Total</th>
                  <th className="w-64 px-3 py-1 font-medium">Cobertura</th>
                </tr>
              </thead>
              <tbody>
                {(d.coverageStats ?? []).map((s) => {
                  const p = pct(s.covered, s.total)
                  return (
                    <tr key={s.label} className="border-t border-border">
                      <td className="px-3 py-1.5">{s.label}</td>
                      <td className="narrow px-3 py-1.5 text-right">{s.covered}</td>
                      <td className="narrow px-3 py-1.5 text-right">{s.total}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 bg-surface-2">
                            <div className={p >= 80 ? 'h-full bg-zone-done' : p >= 50 ? 'h-full bg-zone-progress' : 'h-full bg-zone-fail'} style={{ width: `${Math.min(100, p)}%` }} />
                          </div>
                          <span className="narrow w-14 text-right">{p}%</span>
                          {s.isDeltaAvailable && s.delta !== undefined && <span className="narrow text-[12px] text-muted">{s.delta >= 0 ? '+' : ''}{s.delta.toFixed(1)}</span>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ))}
      </Section>
      <Section title="Artefatos de cobertura">
        {arts.isLoading && <Loading label="Carregando artefatos…" />}
        {covArts.length === 0 && !arts.isLoading && <div className="px-3 py-4 text-muted">Nenhum artefato de cobertura publicado.</div>}
        {covArts.map((a) => (
          <ArtifactTree key={a.id} org={org} project={project} buildId={buildId} artifact={a} onNote={onNote} />
        ))}
      </Section>
    </div>
  )
}
