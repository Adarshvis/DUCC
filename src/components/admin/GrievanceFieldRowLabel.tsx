'use client'

import { useRowLabel } from '@payloadcms/ui'

type FieldRow = { key?: string; label?: string; enabled?: boolean; required?: boolean }

export default function GrievanceFieldRowLabel() {
  const { data, rowNumber } = useRowLabel<FieldRow>()
  const title = data?.label || `Field ${String((rowNumber ?? 0) + 1).padStart(2, '0')}`
  const flags = [data?.required ? 'required' : null, data?.enabled === false ? 'hidden' : null]
    .filter(Boolean)
    .join(', ')

  return (
    <span>
      {title}
      {data?.key ? <span style={{ opacity: 0.6 }}> · {data.key}</span> : null}
      {flags ? <span style={{ opacity: 0.6 }}> ({flags})</span> : null}
    </span>
  )
}
