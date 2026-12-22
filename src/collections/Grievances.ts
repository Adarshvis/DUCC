import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
} from 'payload'
import { schoolAdminAccess } from '../access/roles'
import { GRIEVANCE_STATUSES } from '../grievance/types'
import { sendStatusUpdateEmail } from '../grievance/server'

/** Append a history entry whenever an admin changes the status or the official remarks. */
const recordStatusHistory: CollectionBeforeChangeHook = ({ data, originalDoc, operation, req }) => {
  const now = new Date().toISOString()
  const by = req.user ? String((req.user as { email?: string }).email || req.user.id) : 'System'

  if (operation === 'create') {
    data.statusHistory = [
      { status: data.status || 'submitted', remarks: 'Grievance registered', changedAt: now, changedBy: by },
    ]
    return data
  }

  const statusChanged = data.status !== undefined && data.status !== originalDoc?.status
  const remarksChanged =
    data.remarks !== undefined && (data.remarks || '') !== (originalDoc?.remarks || '')

  if (statusChanged || remarksChanged) {
    const history = Array.isArray(data.statusHistory)
      ? data.statusHistory
      : Array.isArray(originalDoc?.statusHistory)
        ? originalDoc.statusHistory
        : []
    data.statusHistory = [
      ...history,
      {
        status: data.status ?? originalDoc?.status,
        remarks: data.remarks ?? originalDoc?.remarks ?? '',
        changedAt: now,
        changedBy: by,
      },
    ]
  }
  return data
}

const notifyApplicant: CollectionAfterChangeHook = ({ doc, previousDoc, operation, req, context }) => {
  if (operation !== 'update' || context?.skipGrievanceEmail) return doc
  const changed =
    doc.status !== previousDoc?.status || (doc.remarks || '') !== (previousDoc?.remarks || '')
  if (changed && doc.email) {
    // Fire and forget: an SMTP problem must not block the admin's save.
    void sendStatusUpdateEmail(req.payload, {
      referenceNumber: doc.referenceNumber,
      applicantName: doc.applicantName,
      email: doc.email,
      status: doc.status,
      remarks: doc.remarks,
    })
  }
  return doc
}

/** Documents live only with their grievance: delete the files together with it. */
const deleteDocuments: CollectionAfterDeleteHook = async ({ doc, req }) => {
  const ids = (Array.isArray(doc?.documents) ? doc.documents : [])
    .map((d: unknown) => (d && typeof d === 'object' ? (d as { id?: unknown }).id : d))
    .filter((id: unknown): id is number | string => typeof id === 'number' || typeof id === 'string')
  if (!ids.length) return doc
  await req.payload.delete({
    collection: 'grievance-documents',
    where: { id: { in: ids } },
    req,
  })
  return doc
}

const readOnly = { readOnly: true }

/* Last line of defence: every value is checked again here, whatever code path saves it. */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

const safeText =
  (max: number) =>
  (value: unknown): true | string => {
    if (value === null || value === undefined || value === '') return true
    if (typeof value !== 'string') return 'Must be text.'
    if (value.length > max) return `Must be at most ${max} characters.`
    if (CONTROL_CHARS.test(value)) return 'Contains invalid control characters.'
    if (/[<>]/.test(value)) return 'Must not contain < or >.'
    return true
  }

/** Text field with a length cap and the safe-text check. */
const t = (name: string, label: string | undefined, max: number, extra: Record<string, unknown> = {}) => ({
  name,
  type: 'text' as const,
  ...(label ? { label } : {}),
  maxLength: max,
  validate: safeText(max),
  admin: readOnly,
  ...extra,
})

const ta = (name: string, label: string | undefined, max: number, extra: Record<string, unknown> = {}) => ({
  ...t(name, label, max, extra),
  type: 'textarea' as const,
})

export const Grievances: CollectionConfig = {
  slug: 'grievances',
  labels: { singular: 'Grievance', plural: 'Grievances' },
  admin: {
    useAsTitle: 'referenceNumber',
    group: 'Grievance Redressal',
    defaultColumns: [
      'referenceNumber',
      'applicantName',
      'memberTypeLabel',
      'categoryLabel',
      'documents',
      'status',
      'createdAt',
    ],
    listSearchableFields: ['referenceNumber', 'applicantName', 'email', 'memberId', 'rollNo'],
    description: 'Grievances submitted through /grievance-redressal',
  },
  access: {
    // Public submissions go through /api/grievances/submit (OTP verified), never the REST API.
    create: () => false,
    read: schoolAdminAccess,
    update: schoolAdminAccess,
    delete: schoolAdminAccess,
  },
  hooks: {
    beforeChange: [recordStatusHistory],
    afterChange: [notifyApplicant],
    afterDelete: [deleteDocuments],
  },
  fields: [
    {
      name: 'referenceNumber',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      maxLength: 60,
      validate: (value: unknown) =>
        typeof value === 'string' && /^[A-Z0-9][A-Z0-9-]{4,59}$/.test(value)
          ? true
          : 'Reference number can only contain capital letters, digits and hyphens.',
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'submitted',
      options: GRIEVANCE_STATUSES.map((s) => ({ label: s.label, value: s.value })),
      admin: { position: 'sidebar' },
    },
    {
      name: 'remarks',
      type: 'textarea',
      label: 'Official Remarks',
      maxLength: 2000,
      validate: safeText(2000),
      admin: {
        position: 'sidebar',
        description: 'Shown to the applicant on the tracking tab and emailed on change.',
      },
    },
    {
      name: 'emailVerified',
      type: 'checkbox',
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Applicant',
          fields: [
            {
              type: 'row',
              fields: [
                t('memberTypeLabel', 'Member Type', 400),
                t('memberType', 'Member Type Code', 150),
              ],
            },
            {
              type: 'row',
              fields: [
                t('applicantName', undefined, 300, { required: true }),
                {
                  name: 'email',
                  type: 'email',
                  required: true,
                  index: true,
                  admin: readOnly,
                  validate: (value: unknown) =>
                    typeof value === 'string' &&
                    value.length <= 254 &&
                    /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(value)
                      ? true
                      : 'Must be a valid email address (max 254 characters).',
                },
                {
                  ...t('contactNo', 'Contact Number', 15),
                  validate: (value: unknown) =>
                    !value || (typeof value === 'string' && /^[6-9]\d{9}$/.test(value))
                      ? true
                      : 'Must be a 10-digit mobile number.',
                },
              ],
            },
            {
              type: 'row',
              fields: [
                t('memberId', 'Enrollment Number / Employee ID', 300),
                t('rollNo', 'Roll Number', 300),
              ],
            },
            ta('address', 'Correspondence Address', 5000),
            {
              type: 'row',
              fields: [
                t('programme', 'Programme / Class', 300),
                t('college', 'College / Institution', 500),
                t('studentLevel', 'UG / PG / Research', 400),
              ],
            },
            {
              type: 'row',
              fields: [
                t('organizationUnit', 'Organization Unit / Department', 500),
                t('organizationUnitCode', 'Unit Code', 150),
              ],
            },
          ],
        },
        {
          label: 'Grievance',
          fields: [
            {
              type: 'row',
              fields: [
                t('categoryGroupLabel', 'Group', 300),
                t('categoryLabel', 'Category', 500),
                t('category', 'Category Code', 150),
              ],
            },
            {
              type: 'row',
              fields: [
                t('grievanceLevel', 'Grievance Level', 400),
                t('grievancePriority', 'Grievance Priority', 400),
              ],
            },
            ta('description', undefined, 5000, { required: true }),
            ta('solution', 'Proposed Solution', 5000),
            {
              name: 'documents',
              type: 'upload',
              relationTo: 'grievance-documents',
              hasMany: true,
              maxRows: 10,
              label: 'Supporting Documents',
              admin: {
                ...readOnly,
                components: { Cell: '@/components/admin/GrievanceDocumentsCell#default' },
              },
            },
            {
              name: 'customData',
              type: 'json',
              validate: (value: unknown) => {
                if (value === null || value === undefined) return true
                if (typeof value !== 'object' || Array.isArray(value)) return 'Must be an object.'
                const entries = Object.entries(value as Record<string, unknown>)
                if (entries.length > 50) return 'Too many additional fields.'
                for (const [k, v] of entries) {
                  if (typeof v !== 'string') return `"${k}" must be text.`
                  const ok = safeText(5000)(v)
                  if (ok !== true || safeText(300)(k) !== true) return `"${k}": ${ok === true ? 'invalid name' : ok}`
                }
                return true
              },
              label: 'Additional Fields',
              admin: {
                ...readOnly,
                description: 'Values of custom fields added in Grievance Form Settings',
              },
            },
            {
              name: 'declarationAccepted',
              type: 'checkbox',
              admin: readOnly,
            },
          ],
        },
        {
          label: 'History',
          fields: [
            {
              name: 'statusHistory',
              type: 'array',
              admin: { readOnly: true },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'status',
                      type: 'select',
                      options: GRIEVANCE_STATUSES.map((s) => ({ label: s.label, value: s.value })),
                    },
                    { name: 'changedAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
                    { name: 'changedBy', type: 'text' },
                  ],
                },
                { name: 'remarks', type: 'textarea' },
              ],
            },
          ],
        },
      ],
    },
  ],
}
