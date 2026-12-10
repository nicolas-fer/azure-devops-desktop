import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ErrorBox, Loading, ScreenBoundary } from '@/components/ui'
import { useAccounts } from '@/lib/context'
import { home, orgSettings, projectFeatures, projectSettings, search, userSettings } from '@/features/registry'
import type { FeatureModule } from '@/features/types'
import { Sidebar } from '@/shell/Sidebar'
import { TopBar } from '@/shell/TopBar'
import { LAST_KEY, readLast } from '@/shell/storage'

export function App() {
  const pat = useQuery({ queryKey: ['hasPat'], queryFn: () => window.ado.hasPat(), staleTime: Infinity })
  if (pat.isLoading) return <Loading />
  if (!pat.data)
    return <ErrorBox error="A variável de ambiente AZURE_DEVOPS_EXT_PAT não está definida. Defina-a e reinicie o app." />
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/:org/*" element={<OrgShell />} />
    </Routes>
  )
}

/** Escolhe a organização inicial: última usada, AZURE_DEVOPS_ORG, ou a primeira acessível pelo PAT. */
function Landing() {
  const accounts = useAccounts()
  const defaultOrg = useQuery({ queryKey: ['defaultOrg'], queryFn: () => window.ado.defaultOrg(), staleTime: Infinity })
  const last = readLast()
  if (defaultOrg.isLoading) return <Loading label="Conectando ao Azure DevOps…" />
  // AZURE_DEVOPS_ORG (ou a última org usada) dispensa listar organizações: PATs restritos a uma org
  // não têm acesso à lista global de contas e não devem travar a abertura.
  const known = last.org ?? defaultOrg.data ?? undefined
  if (known) {
    if (last.org === known && last.project) return <Navigate to={`/${known}/${encodeURIComponent(last.project)}/boards`} replace />
    return <Navigate to={`/${known}/_home`} replace />
  }
  if (accounts.isError)
    return (
      <ErrorBox error="Não foi possível listar suas organizações com este PAT. Gere o token com acesso a “All accessible organizations” ou defina a variável AZURE_DEVOPS_ORG com o nome da organização e reinicie o app." />
    )
  if (accounts.isLoading) return <Loading label="Conectando ao Azure DevOps…" />
  const org = accounts.data?.[0]?.accountName
  if (!org) return <ErrorBox error="Nenhuma organização encontrada para este PAT." />
  if (last.org === org && last.project) return <Navigate to={`/${org}/${encodeURIComponent(last.project)}/boards`} replace />
  return <Navigate to={`/${org}/_home`} replace />
}

function OrgShell() {
  const { org = '' } = useParams()
  return (
    <div className="flex h-full flex-col">
      <Routes>
        <Route path=":project/*" element={<TopBar org={org} />} />
        <Route path="*" element={<TopBar org={org} />} />
      </Routes>
      <div className="flex min-h-0 flex-1">
        <Routes>
          <Route path="_home/*" element={<OrgLevel feature={home} />} />
          <Route path="_settings/*" element={<OrgLevel feature={orgSettings} sidebar />} />
          <Route path="_usersettings/*" element={<OrgLevel feature={userSettings} sidebar />} />
          <Route path="_search/*" element={<OrgLevel feature={search} />} />
          <Route path=":project/*" element={<ProjectShell />} />
          <Route path="*" element={<Navigate to="_home" replace />} />
        </Routes>
      </div>
    </div>
  )
}

/** Área de trabalho: as features ocupam a altura toda e controlam o próprio scroll interno. */
function Main({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-auto bg-bg">
      <ScreenBoundary resetKey={pathname}>{children}</ScreenBoundary>
    </main>
  )
}

function OrgLevel({ feature, sidebar }: { feature: FeatureModule; sidebar?: boolean }) {
  const { org = '' } = useParams()
  return (
    <>
      {sidebar && <Sidebar features={[feature]} base={`/${org}`} />}
      <Main>
        <feature.Routes />
      </Main>
    </>
  )
}

function ProjectShell() {
  const { org = '', project = '' } = useParams()
  useEffect(() => {
    localStorage.setItem(LAST_KEY, JSON.stringify({ org, project }))
  }, [org, project])
  const base = `/${org}/${encodeURIComponent(project)}`
  return (
    <>
      <Sidebar features={projectFeatures} base={base} settings={projectSettings} org={org} project={project} />
      <Main>
        <Routes>
          {[...projectFeatures, projectSettings].map((f) => (
            <Route key={f.id} path={`${f.path}/*`} element={<f.Routes />} />
          ))}
          <Route path="*" element={<Navigate to="boards" replace />} />
        </Routes>
      </Main>
    </>
  )
}
