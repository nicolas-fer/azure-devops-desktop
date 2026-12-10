// Repositório sem código: Commits, Branches, Pushes e Tags mostram o estado vazio em vez de uma faixa de erro
// e nem disparam as consultas da tela (mesma detecção de FilesScreen: heads carregou e veio vazio).
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Loading, PageHeader } from '@/components/ui'
import { seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { RepoSwitcher, useRefs, useReposBase } from '../repoParts'
import type { GitRepo } from '../repoApi'

export function EmptyRepoGate({ repo, title, screen, children }: { repo: GitRepo; title: string; screen: string; children: ReactNode }) {
  const { org, project } = useScope()
  const base = useReposBase()
  const navigate = useNavigate()
  const heads = useRefs(org, project, repo.name, 'heads')
  const empty = heads.isSuccess && heads.data.length === 0
  if (!heads.isLoading && !empty) return <>{children}</>
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title={title} subtitle={repo.name} actions={<RepoSwitcher screen={screen} repo={repo} />} />
      {heads.isLoading ? (
        <Loading label="Carregando repositório…" />
      ) : (
        <Empty title={`${repo.name} está vazio`}>
          <p>Ainda não há commits, branches nem tags. Em Arquivos você clona, importa ou inicializa o repositório com um README.</p>
          <div className="mt-4">
            <Button variant="primary" onClick={() => navigate(`${base}/files/${seg(repo.name)}`)}>
              Ir para Arquivos
            </Button>
          </div>
        </Empty>
      )}
    </div>
  )
}
