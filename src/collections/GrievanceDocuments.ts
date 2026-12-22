import type { CollectionConfig } from 'payload'
import { schoolAdminAccess } from '../access/roles'

const uploadDir = process.env.CMS_GRIEVANCE_UPLOAD_DIR || 'grievance-documents'

export const GrievanceDocuments: CollectionConfig = {
  slug: 'grievance-documents',
  labels: {
    singular: 'Grievance Document',
    plural: 'Grievance Documents',
  },
  admin: {
    // Managed from the Grievances collection (Documents column / Grievance tab).
    hidden: true,
    group: 'Grievance Redressal',
    description: 'Supporting documents uploaded with grievances',
    defaultColumns: ['filename', 'referenceNumber', 'mimeType', 'filesize', 'createdAt'],
  },
  access: {
    // Created only by the /api/grievances/submit route (Local API). Files are never public.
    create: () => false,
    read: schoolAdminAccess,
    update: schoolAdminAccess,
    delete: schoolAdminAccess,
  },
  upload: {
    staticDir: uploadDir,
    mimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  fields: [
    {
      name: 'referenceNumber',
      type: 'text',
      admin: { readOnly: true },
    },
  ],
}
