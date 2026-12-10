import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { useProjects, useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, Loading, PageHeader, Section, Select, Table, Tabs, Toolbar, ToolbarGroup, ToolbarSearch, formatDate } from '@/components/ui'
import { errMsg } from '../projectSettings/shared'
import { downloadText, toCsv } from './geralParts/download'
import { levelLabel, LEVELS } from './geralParts/levels'
import { RowMenu } from './geralParts/RowMenu'
import { GroupRules } from './geralParts/GroupRules'
import { AccessLevelModal, AddUsersModal, ManageUserModal, RemoveUser } from './geralParts/UserDialogs'
import { fetchAllUsers, fetchLicenseSummary, neverAccessed, userPatch, type UserEntitlement } from './geralParts/usersApi'

export function OrgUsers() {
  const { org } = useScope()
  const projects = useProjects(org)
  const qc = useQueryClient()
  const users = useQuery({ queryKey: ['os', org, 'users'], enabled: !!org, queryFn: () => fetchAllUsers(org) })
  const summary = useQuery({ queryKey: ['os', org, 'license-summary'], enabled: !!org, queryFn: () => fetchLicenseSummary(org) })
  const [tab, setTab] = useState<'users' | 'rules'>('users')
  const [text, setText] = useState('')
  const [level, setLevel] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<UserEntitlement | null>(null)
  const [managing, setManaging] = useState<UserEntitlement | null>(null)
  const [removing, setRemoving] = useState<UserEntitlement | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['os', org, 'users'] })
    qc.invalidateQueries({ queryKey: ['os', org, 'license-summary'] })
  }

  const resend = useMutation({
    mutationFn: (user: UserEntitlement) => userPatch(org, user.id, [], { resendInvite: true }),
    onSuccess: () => setNotice('Convite reenviado.'),
    onError: (reason) => setNotice(errMsg(reason))
  })

  const clearDirect = useMutation({
    mutationFn: (user: UserEntitlement) => {
      const kept = (user.projectEntitlements ?? []).filter((item) => item.assignmentSource === 'groupRule')
      return userPatch(org, user.id, [{ op: 'replace', path: '/projectEntitlements', value: kept }])
    },
    onSuccess: () => {
      setNotice('Atribuições diretas removidas.')
      invalidate()
    },
    onError: (reason) => setNotice(errMsg(reason))
  })

  const shown = useMemo(() => {
    const query = text.trim().toLowerCase()
    return (users.data ?? []).filter((user) => {
      const name = `${user.user?.displayName ?? ''} ${user.user?.mailAddress ?? ''} ${user.user?.principalName ?? ''}`.toLowerCase()
      if (query && !name.includes(query)) return false
      if (level && user.accessLevel?.accountLicenseType !== level) return false
      return true
    })
  }, [users.data, text, level])

  const exportCsv = () => {
    const rows = [
      ['Nome', 'E-mail', 'Nível de acesso', 'Último acesso', 'Data de criação'],
      ...shown.map((user) => [
        user.user?.displayName ?? '',
        user.user?.mailAddress ?? user.user?.principalName ?? '',
        levelLabel(user.accessLevel?.accountLicenseType),
        neverAccessed(user.lastAccessedDate) ? '' : formatDate(user.lastAccessedDate),
        formatDate(user.dateCreated)
      ])
    ]
    downloadText('usuarios.csv', toCsv(rows), 'text/csv;charset=utf-8')
  }

  return (
    <>
      <PageHeader
        title="Usuários"
        subtitle={users.data && tab === 'users' ? `${shown.length} ${shown.length === 1 ? 'usuário' : 'usuários'}` : undefined}
        actions={
          tab === 'users' ? (
            <>
              <Button icon={<AdoIcon name="Download" size={14} />} onClick={exportCsv} disabled={!users.data?.length}>
                Exportar usuários
              </Button>
              <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setAdding(true)}>
                Adicionar usuários
              </Button>
            </>
          ) : undefined
        }
      >
        <Tabs
          tabs={[
            { key: 'users', label: 'Usuários', count: users.data?.length },
            { key: 'rules', label: 'Regras de grupo' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {summary.data && summary.data.length > 0 && (
          <div className="flex flex-wrap gap-3 text-sm">
            {summary.data.map((item) => (
              <div key={item.accountLicenseType ?? item.licenseName} className="rounded-md bg-surface px-3 py-2 shadow-sm">
                <div className="text-muted">{item.licenseName ?? levelLabel(item.accountLicenseType)}</div>
                <div className="font-semibold">
                  {item.assigned ?? 0} em uso
                  {typeof item.total === 'number' && item.total >= 0 ? ` / ${item.total}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === 'rules' ? (
          <GroupRules org={org} projects={projects.data ?? []} />
        ) : (
          <>
            <Toolbar className="mx-0! my-0!">
              <ToolbarSearch value={text} onChange={(event) => setText(event.target.value)} placeholder="Filtrar por nome ou e-mail" aria-label="Filtrar usuários" />
              <ToolbarGroup>
                <Select value={level} onChange={(event) => setLevel(event.target.value)} aria-label="Filtrar por nível de acesso" className="w-64">
                  <option value="">Todos os níveis</option>
                  {LEVELS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </ToolbarGroup>
            </Toolbar>
            {notice && <div className="text-sm text-muted">{notice}</div>}
            {users.isLoading && <Loading label="Carregando usuários…" />}
            {users.isError && <ErrorBox error={users.error} onRetry={() => users.refetch()} />}
            {users.data &&
              (shown.length === 0 ? (
                <Empty title={text || level ? 'Nenhum usuário com esse filtro' : 'Nenhum usuário encontrado'} />
              ) : (
                <Section title="Usuários e níveis de acesso">
                  <Table
                    persistKey="orgSettings.users"
                    rows={shown}
                    rowKey={(user) => user.id}
                    columns={[
                      {
                        key: 'name',
                        header: 'Nome',
                        render: (user) => (
                          <span>
                            <span className="block font-semibold">{user.user?.displayName ?? '—'}</span>
                            <span className="block text-muted">{user.user?.mailAddress ?? user.user?.principalName ?? ''}</span>
                          </span>
                        ),
                        sortValue: (user) => user.user?.displayName
                      },
                      {
                        key: 'level',
                        header: 'Nível de acesso',
                        render: (user) => levelLabel(user.accessLevel?.accountLicenseType),
                        sortValue: (user) => levelLabel(user.accessLevel?.accountLicenseType)
                      },
                      {
                        key: 'last',
                        header: 'Último acesso',
                        render: (user) => (neverAccessed(user.lastAccessedDate) ? <span className="text-muted">Nunca</span> : <span className="text-muted">{formatDate(user.lastAccessedDate)}</span>),
                        sortValue: (user) => user.lastAccessedDate
                      },
                      {
                        key: 'created',
                        header: 'Data de criação',
                        render: (user) => <span className="text-muted">{formatDate(user.dateCreated) || '—'}</span>,
                        sortValue: (user) => user.dateCreated
                      },
                      {
                        key: 'act',
                        header: '',
                        align: 'right',
                        width: 48,
                        render: (user) => (
                          <RowMenu
                            title={`Ações de ${user.user?.displayName ?? 'usuário'}`}
                            items={[
                              { key: 'level', label: 'Alterar nível de acesso', onSelect: () => { setNotice(null); setEditing(user) } },
                              { key: 'manage', label: 'Gerenciar usuário', onSelect: () => { setNotice(null); setManaging(user) } },
                              { key: 'invite', label: 'Reenviar convite', onSelect: () => { setNotice(null); resend.mutate(user) } },
                              { key: 'direct', label: 'Remover atribuições diretas', onSelect: () => { setNotice(null); clearDirect.mutate(user) } },
                              { key: 'remove', label: 'Remover da organização', danger: true, onSelect: () => { setNotice(null); setRemoving(user) } }
                            ]}
                          />
                        )
                      }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
      </div>
      {adding && <AddUsersModal org={org} projects={projects.data ?? []} onDone={() => { setAdding(false); invalidate() }} onClose={() => setAdding(false)} />}
      {editing && <AccessLevelModal org={org} user={editing} onDone={() => { setEditing(null); invalidate() }} onClose={() => setEditing(null)} />}
      {managing && (
        <ManageUserModal org={org} user={managing} projects={projects.data ?? []} onDone={() => { setManaging(null); invalidate() }} onClose={() => setManaging(null)} />
      )}
      {removing && <RemoveUser org={org} user={removing} onDone={() => { setRemoving(null); invalidate() }} onClose={() => setRemoving(null)} />}
    </>
  )
}
