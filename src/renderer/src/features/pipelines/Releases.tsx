// Releases (vsrm): definições à esquerda, abas Releases/Deployments/Analytics, Criar release, editor da definição e detalhe da release.
// A implementação fica em ./releaseParts; este arquivo mantém os exports usados pelas rotas.
import { ReleaseDetailPage } from './releaseParts/ReleaseDetailPage'
import { ReleasesPageView } from './releaseParts/ReleasesPageView'

/** Lista de definições à esquerda e releases da definição escolhida à direita. */
export function ReleasesPage() {
  return <ReleasesPageView />
}

/** Detalhe de uma release: Pipeline, Variáveis, Histórico, Logs, Deployments, Commits e Work items. */
export function ReleaseDetail() {
  return <ReleaseDetailPage />
}
