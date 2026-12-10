// Ações sobre stages de uma execução (Reexecutar stage, Reexecutar jobs com falha, Cancelar).
import { useMutation } from '@tanstack/react-query'
import { ado, seg } from '@/lib/api'
import type { TimelineRecord } from '../types'

export type StageAction = 'rerun' | 'retryFailed' | 'cancel'

export function useStageAction(org: string, project: string, buildId: number, onDone: (msg: string) => void) {
  return useMutation({
    mutationFn: async ({ stage, action }: { stage: TimelineRecord; action: StageAction }) => {
      const body =
        action === 'rerun' ? { state: 'retry', forceRetryAllJobs: true } : action === 'retryFailed' ? { state: 'retry', forceRetryAllJobs: false } : { state: 'cancel' }
      await ado({
        org,
        path: `${seg(project)}/_apis/build/builds/${buildId}/stages/${encodeURIComponent(stage.identifier ?? stage.name)}`,
        method: 'PATCH',
        body,
        apiVersion: '7.1-preview.1'
      })
      return action
    },
    onSuccess: (action) =>
      onDone(action === 'cancel' ? 'Cancelamento do stage solicitado.' : action === 'rerun' ? 'Stage reexecutado.' : 'Jobs com falha reexecutados.')
  })
}
