import { AdoIcon } from '@/components/AdoIcon'
// Aba Conflitos: arquivos em conflito no merge e orientação para resolver.
import { Button, Empty, ErrorBox, Loading, Section } from '@/components/ui'
import { openExternal } from '@/lib/api'
import { usePrConflicts } from './prApi'
import type { GitPullRequest } from '../repoApi'

const TYPE_LABEL: Record<string, string> = {
  none: 'Conflito',
  addAdd: 'Adicionado nos dois lados',
  addRename: 'Adicionado e renomeado',
  deleteEditSource: 'Excluído no destino, editado na origem',
  deleteEditTarget: 'Editado no destino, excluído na origem',
  deleteRename: 'Excluído e renomeado',
  directoryFile: 'Pasta contra arquivo',
  editEdit: 'Editado nos dois lados',
  renameAdd: 'Renomeado e adicionado',
  renameDelete: 'Renomeado e excluído',
  renameRename: 'Renomeado nos dois lados'
}

export function ConflictsTab({ org, project, pr, url }: { org: string; project: string; pr: GitPullRequest; url: string }) {
  const q = usePrConflicts(org, project, pr)
  const rows = q.data ?? []
  return (
    <div className="scroll flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      <Section
        title={`Arquivos em conflito · ${rows.length}`}
        actions={
          <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" className="size-3.5" />} onClick={() => openExternal(`${url}?_a=overview`)}>
            Resolver no portal
          </Button>
        }
      >
        {q.isLoading && <Loading label="Carregando conflitos…" />}
        {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
        {q.data && rows.length === 0 && <Empty title="Nenhum arquivo em conflito listado" />}
        {rows.map((c) => (
          <div key={c.conflictId} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0">
            <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{c.conflictPath ?? '(sem caminho)'}</span>
            <span className="text-[12px] text-muted whitespace-nowrap">{TYPE_LABEL[c.conflictType ?? 'none'] ?? c.conflictType}</span>
          </div>
        ))}
      </Section>
      <Section title="Como resolver">
        <ol className="flex list-decimal flex-col gap-1.5 p-4 pl-8 text-sm">
          <li>Atualize a branch de origem com o destino: faça merge ou rebase de <code className="font-mono">{pr.targetRefName.replace('refs/heads/', '')}</code> em <code className="font-mono">{pr.sourceRefName.replace('refs/heads/', '')}</code> no seu clone.</li>
          <li>Resolva os arquivos listados acima, faça commit e envie (push) a branch de origem.</li>
          <li>A pull request reavalia o merge sozinha; quando o conflito sumir, esta aba desaparece e o botão Concluir é liberado.</li>
        </ol>
        <div className="border-t border-border px-4 py-2 text-[12px] text-muted">A resolução de conflito direto pelo portal exige a interface web, pois a API pública não expõe essa edição.</div>
      </Section>
    </div>
  )
}
