// Consultas do editor YAML (catálogo de tasks da organização).
import { useQuery } from '@tanstack/react-query'
import { adoList } from '@/lib/api'
import type { TaskDefinition } from './model'

export function useTaskCatalog(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'tasks'],
    enabled: !!org && !!project,
    staleTime: 10 * 60_000,
    queryFn: () => adoList<TaskDefinition>({ org, path: '_apis/distributedtask/tasks' })
  })
}
