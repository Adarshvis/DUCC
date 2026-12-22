import type { DefaultServerCellComponentProps } from 'payload'

type DocInfo = { id: number | string; filename?: string | null; url?: string | null; filesize?: number | null }

const linkStyle = { color: 'var(--theme-success-750, #2b6cb0)', textDecoration: 'underline' } as const

function fileSize(bytes?: number | null) {
  if (!bytes) return ''
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`
}

function FileLink({ doc }: { doc: DocInfo }) {
  return (
    <a href={doc.url || '#'} target="_blank" rel="noopener noreferrer" style={linkStyle} title={doc.filename || ''}>
      {doc.filename || `Document ${doc.id}`}
    </a>
  )
}

/**
 * List-view cell for Grievances → Supporting Documents.
 * One file: a link that opens it. Several: a dropdown that expands to the list of links.
 */
export default async function GrievanceDocumentsCell({ cellData, payload }: DefaultServerCellComponentProps) {
  const raw: unknown[] = Array.isArray(cellData) ? cellData : cellData ? [cellData] : []
  const ids = raw
    .map((d) => (d && typeof d === 'object' ? (d as { id?: number | string }).id : d))
    .filter((id): id is number | string => typeof id === 'number' || typeof id === 'string')

  if (!ids.length) return <span style={{ opacity: 0.5 }}>—</span>

  const { docs } = await payload.find({
    collection: 'grievance-documents',
    where: { id: { in: ids } },
    depth: 0,
    limit: ids.length,
    pagination: false,
    select: { filename: true, url: true, filesize: true },
  })
  // Keep the order the applicant attached them in.
  const byId = new Map(docs.map((d) => [String(d.id), d as DocInfo]))
  const files = ids.map((id) => byId.get(String(id))).filter((d): d is DocInfo => Boolean(d))

  if (!files.length) return <span style={{ opacity: 0.5 }}>—</span>
  if (files.length === 1) return <FileLink doc={files[0]} />

  return (
    <details style={{ minWidth: 160 }}>
      <summary style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>{files.length} documents</summary>
      <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'grid', gap: 4 }}>
        {files.map((doc) => (
          <li key={String(doc.id)} style={{ whiteSpace: 'nowrap' }}>
            <FileLink doc={doc} />
            {doc.filesize ? <span style={{ opacity: 0.6, marginLeft: 6 }}>({fileSize(doc.filesize)})</span> : null}
          </li>
        ))}
      </ul>
    </details>
  )
}
