import { AdoIcon } from '@/components/AdoIcon'
import { openExternal } from '@/lib/api'
import { Button, Empty, PageHeader } from '@/components/ui'

/** Página do portal do Azure DevOps que não tem API pública: só dá para abrir no navegador. */
export function WebOnlyPage({ title, description, url }: { title: string; description: string; url: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <Empty title="Esta página não tem API pública">
        <p>{description}</p>
        <div className="mt-4 flex justify-center">
          <Button variant="primary" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => void openExternal(url)}>
            Abrir no navegador
          </Button>
        </div>
      </Empty>
    </div>
  )
}
