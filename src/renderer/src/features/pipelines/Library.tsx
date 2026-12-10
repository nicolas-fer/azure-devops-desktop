// Library: grupos de variáveis e secure files, no formato do portal (lista + página do item). Estado na query string (?tab=&group=&file=).
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Input, PageHeader, Tabs, Toolbar } from '@/components/ui'
import { useScope } from '@/lib/context'
import { GroupsList } from './libraryParts/GroupsList'
import { GroupPage, cloneDraft, type GroupDraft } from './libraryParts/GroupPage'
import { SecureFilePage, SecureFilesList, UploadSecureFileModal } from './libraryParts/SecureFiles'
import { AdoIcon } from '@/components/AdoIcon'

type LibTab = 'groups' | 'securefiles'

export function Library() {
  const { org, project } = useScope()
  const [params, setParams] = useSearchParams()
  const tab: LibTab = params.get('tab') === 'securefiles' ? 'securefiles' : 'groups'
  const groupParam = params.get('group')
  const fileParam = params.get('file')
  const [search, setSearch] = useState('')
  const [upload, setUpload] = useState(false)
  const [template, setTemplate] = useState<GroupDraft | null>(null)

  const go = (next: Record<string, string>) => setParams(next, { replace: false })
  const toList = (t: LibTab) => go(t === 'groups' ? {} : { tab: t })

  if (tab === 'groups' && groupParam) {
    const id = groupParam === 'new' ? null : Number(groupParam)
    return (
      <GroupPage
        key={groupParam}
        org={org}
        project={project}
        groupId={id}
        template={id === null ? template : null}
        onBack={() => {
          setTemplate(null)
          toList('groups')
        }}
        onOpen={(gid) => {
          setTemplate(null)
          go({ group: String(gid) })
        }}
        onClone={(g) => {
          setTemplate(cloneDraft(g))
          go({ group: 'new' })
        }}
      />
    )
  }
  if (tab === 'securefiles' && fileParam) {
    return <SecureFilePage key={fileParam} org={org} project={project} fileId={fileParam} onBack={() => toList('securefiles')} />
  }

  return (
    <>
      <PageHeader
        title="Library"
        actions={
          tab === 'groups' ? (
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => { setTemplate(null); go({ group: 'new' }) }}>
              Grupo de variáveis
            </Button>
          ) : (
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setUpload(true)}>
              Secure file
            </Button>
          )
        }
      >
        <Tabs<LibTab>
          value={tab}
          onChange={(t) => {
            setSearch('')
            toList(t)
          }}
          tabs={[
            { key: 'groups', label: 'Grupos de variáveis' },
            { key: 'securefiles', label: 'Secure files' }
          ]}
        />
      </PageHeader>
      <Toolbar className="bg-bg">
        <Input className="w-64" placeholder={tab === 'groups' ? 'Buscar grupos de variáveis' : 'Buscar secure files'} aria-label="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Toolbar>
      {tab === 'groups' ? (
        <GroupsList org={org} project={project} search={search} onOpen={(id) => go({ group: String(id) })} />
      ) : (
        <SecureFilesList org={org} project={project} search={search} onOpen={(id) => go({ tab: 'securefiles', file: id })} />
      )}
      {upload && (
        <UploadSecureFileModal
          org={org}
          project={project}
          onClose={() => setUpload(false)}
          onDone={(f) => {
            setUpload(false)
            go({ tab: 'securefiles', file: f.id })
          }}
        />
      )}
    </>
  )
}
