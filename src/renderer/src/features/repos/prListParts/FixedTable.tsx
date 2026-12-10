// Visão em tabela (colunas ID, Título, Repositório, Branches, Autor, Revisores e Atualizado).
import { Table, type Column, type Zone } from '@/components/ui'
import type { GitPullRequest } from '../repoApi'

export function FixedTable({
  rows,
  columns,
  rowKey,
  zone,
  mine,
  onRowClick
}: {
  rows: GitPullRequest[]
  columns: Column<GitPullRequest>[]
  rowKey: (r: GitPullRequest) => string | number
  zone: (r: GitPullRequest) => Zone
  mine: (r: GitPullRequest) => boolean
  onRowClick: (r: GitPullRequest) => void
}) {
  return <Table rows={rows} columns={columns} rowKey={rowKey} zone={zone} mine={mine} onRowClick={onRowClick} persistKey="repos.pullrequests" />
}
