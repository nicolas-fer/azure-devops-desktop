import { Route, Routes } from 'react-router-dom'
import { ProcessRoutes } from './processParts/ProcessScreens'

/** Processos de trabalho da organização: lista, herança e edição do layout. */
export function OrgProcesses() {
  return (
    <Routes>
      <Route path="*" element={<ProcessRoutes />} />
    </Routes>
  )
}
