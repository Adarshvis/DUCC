import type { Field, GlobalConfig } from 'payload'
import { schoolAdminAccess } from '../access/roles'
import { HARD_MAX, INPUT_FORMATS } from '../grievance/types'

const OPTION_VALUE_MAX = 150
const OPTION_LABEL_MAX = 250

/** Option values are referenced by other lists, so keep them simple. */
const validateOptionValue = (value: unknown) => {
  const v = typeof value === 'string' ? value.trim() : ''
  if (!v) return 'Value is required.'
  if (!/^[\p{L}\p{M}\p{N} _.,()&':\/-]+$/u.test(v)) {
    return "Use only letters, digits, spaces and _ . , ( ) & ' : / -"
  }
  return true
}

const validateOptionLabel = (value: unknown) => {
  const v = typeof value === 'string' ? value.trim() : ''
  if (!v) return 'Label is required.'
  if (/[<>]/.test(v)) return 'Label must not contain < or >.'
  return true
}

const validateLinkUrl = (value: unknown) => {
  const v = typeof value === 'string' ? value.trim() : ''
  if (!/^(\/|#|https?:\/\/|mailto:|tel:)/i.test(v)) {
    return 'URL must start with "/", "https://", "http://", "mailto:", "tel:" or "#".'
  }
  return true
}

const enabledField: Field = {
  name: 'enabled',
  type: 'checkbox',
  defaultValue: true,
  admin: { width: '15%' },
}

/** value + label + enabled row, used by most dropdown lists */
const simpleOptionFields = (valueDescription?: string): Field[] => [
  {
    type: 'row',
    fields: [
      {
        name: 'value',
        type: 'text',
        required: true,
        maxLength: OPTION_VALUE_MAX,
        validate: validateOptionValue,
        admin: { width: '25%', description: valueDescription },
      },
      { name: 'label', type: 'text', required: true, maxLength: OPTION_LABEL_MAX, validate: validateOptionLabel, admin: { width: '60%' } },
      enabledField,
    ],
  },
]

const text = (name: string, label: string, defaultValue?: string): Field => ({
  name,
  label,
  type: 'text',
  defaultValue,
})

export const GrievanceSettings: GlobalConfig = {
  slug: 'grievance-settings',
  label: 'Grievance Form Settings',
  admin: {
    group: 'Grievance Redressal',
    description:
      'Configure the public Student Grievance Redressal page (/grievance-redressal): fields, dropdown options, OTP and notifications.',
  },
  access: {
    // Read through the Local API on the server; the public page only receives a filtered copy.
    read: schoolAdminAccess,
    update: schoolAdminAccess,
  },
  fields: [
    {
      name: 'seeded',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description:
          'Set automatically after the default University of Delhi options are loaded. Untick and save to reload the defaults on the next page visit (this overwrites every list).',
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Page Text',
          fields: [
            text('kicker', 'Kicker (above heading)'),
            text('pageHeading', 'Page Heading'),
            { name: 'intro', type: 'textarea', label: 'Intro' },
            text('sectionHeading', 'Registration Tab Title'),
            { name: 'infoBanner', type: 'textarea', label: 'Notice shown above the form' },
            { name: 'declarationText', type: 'textarea', label: 'Declaration Text' },
            {
              name: 'requireDeclaration',
              type: 'checkbox',
              label: 'Declaration must be ticked before submission',
              defaultValue: true,
            },
            {
              name: 'showTrackerTab',
              type: 'checkbox',
              label: 'Show "Track Submitted Grievance" tab',
              defaultValue: true,
            },
            text('trackerHeading', 'Tracking Tab Title'),
            { name: 'trackerIntro', type: 'textarea', label: 'Tracking Intro' },
            {
              name: 'referencePrefix',
              type: 'text',
              label: 'Reference Number Prefix',
              defaultValue: 'DU-GRV',
              maxLength: 20,
              validate: (value: unknown) =>
                !value || (typeof value === 'string' && /^[A-Z0-9][A-Z0-9-]{0,19}$/.test(value))
                  ? true
                  : 'Use capital letters, digits and hyphens only (e.g. DU-GRV).',
              admin: { description: 'Reference numbers look like PREFIX-2026-0001-123' },
            },
            {
              name: 'helpLinks',
              type: 'array',
              label: 'Sidebar: Official Guidelines & Cells',
              labels: { singular: 'Link', plural: 'Links' },
              admin: { initCollapsed: true },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'label', type: 'text', required: true, admin: { width: '50%' } },
                    { name: 'url', type: 'text', required: true, validate: validateLinkUrl, admin: { width: '35%' } },
                    {
                      name: 'newTab',
                      type: 'checkbox',
                      label: 'New tab',
                      defaultValue: true,
                      admin: { width: '15%' },
                    },
                  ],
                },
                { name: 'note', type: 'text' },
              ],
            },
          ],
        },
        {
          label: 'Form Fields',
          description:
            'Order, labels, visibility and validation of every form field. Built-in keys (memberType, email, category, …) keep their special behaviour; any other key becomes a custom field saved with the grievance.',
          fields: [
            {
              name: 'fields',
              type: 'array',
              labels: { singular: 'Field', plural: 'Fields' },
              admin: {
                initCollapsed: true,
                components: {
                  RowLabel: '@/components/admin/GrievanceFieldRowLabel#default',
                },
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'key',
                      type: 'text',
                      required: true,
                      admin: {
                        width: '30%',
                        description: 'Do not rename built-in keys.',
                      },
                    },
                    { name: 'label', type: 'text', required: true, admin: { width: '70%' } },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'fieldType',
                      type: 'select',
                      required: true,
                      defaultValue: 'text',
                      options: [
                        { label: 'Text', value: 'text' },
                        { label: 'Phone', value: 'tel' },
                        { label: 'Email', value: 'email' },
                        { label: 'Textarea', value: 'textarea' },
                        { label: 'Dropdown', value: 'select' },
                        { label: 'Searchable Dropdown', value: 'searchable-select' },
                        { label: 'File', value: 'file' },
                      ],
                      admin: { width: '25%' },
                    },
                    {
                      name: 'visibleFor',
                      type: 'select',
                      required: true,
                      defaultValue: 'all',
                      options: [
                        { label: 'Everyone', value: 'all' },
                        { label: 'Students only', value: 'student_only' },
                        { label: 'Employees & Guests (non-students)', value: 'non_student' },
                        { label: 'Students & Employees', value: 'employee_and_student' },
                        { label: 'When "Upload document" = Yes', value: 'when_upload_yes' },
                      ],
                      admin: { width: '30%' },
                    },
                    {
                      name: 'width',
                      type: 'select',
                      defaultValue: 'half',
                      options: [
                        { label: 'Half', value: 'half' },
                        { label: 'Full', value: 'full' },
                      ],
                      admin: { width: '15%' },
                    },
                    {
                      name: 'enabled',
                      type: 'checkbox',
                      defaultValue: true,
                      admin: { width: '15%' },
                    },
                    {
                      name: 'required',
                      type: 'checkbox',
                      defaultValue: false,
                      admin: { width: '15%' },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'placeholder', type: 'text', admin: { width: '45%' } },
                    { name: 'helpText', type: 'text', admin: { width: '40%' } },
                    {
                      name: 'maxWords',
                      type: 'number',
                      min: 1,
                      admin: { width: '15%', description: 'Textarea only' },
                    },
                  ],
                },
                {
                  type: 'row',
                  admin: {
                    condition: (_, sibling) =>
                      ['text', 'tel', 'email', 'textarea'].includes(sibling?.fieldType),
                  },
                  fields: [
                    {
                      name: 'inputFormat',
                      type: 'select',
                      label: 'Allowed input',
                      options: INPUT_FORMATS.map((f) => ({ label: f.label, value: f.value })),
                      admin: {
                        width: '50%',
                        description:
                          'Checked while typing and again on the server. Blank = default for this field.',
                      },
                    },
                    {
                      name: 'minLength',
                      type: 'number',
                      label: 'Min characters',
                      min: 0,
                      max: HARD_MAX.textarea,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'maxLength',
                      type: 'number',
                      label: 'Max characters',
                      min: 1,
                      max: HARD_MAX.textarea,
                      admin: {
                        width: '25%',
                        description: `Capped at ${HARD_MAX.text} (text) / ${HARD_MAX.textarea} (textarea).`,
                      },
                      validate: (value: unknown, { siblingData }: { siblingData: any }) => {
                        const max = typeof value === 'number' ? value : null
                        const min = typeof siblingData?.minLength === 'number' ? siblingData.minLength : null
                        if (max !== null && min !== null && min > max) {
                          return 'Max characters must be greater than or equal to Min characters.'
                        }
                        return true
                      },
                    },
                  ],
                },
                {
                  name: 'options',
                  type: 'textarea',
                  admin: {
                    description:
                      'Custom dropdown fields only: one option per line. Built-in dropdowns use the option tabs.',
                    condition: (_, sibling) =>
                      sibling?.fieldType === 'select' || sibling?.fieldType === 'searchable-select',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Member Types & Levels',
          fields: [
            {
              name: 'memberTypes',
              type: 'array',
              labels: { singular: 'Member Type', plural: 'Member Types' },
              admin: {
                description:
                  '"Kind" decides which fields show (Students only / Non-students). The value is referenced by Category Groups and Categories.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'value', type: 'text', required: true, maxLength: OPTION_VALUE_MAX, validate: validateOptionValue, admin: { width: '15%' } },
                    { name: 'label', type: 'text', required: true, maxLength: OPTION_LABEL_MAX, validate: validateOptionLabel, admin: { width: '45%' } },
                    {
                      name: 'kind',
                      type: 'select',
                      required: true,
                      defaultValue: 'student',
                      options: [
                        { label: 'Student', value: 'student' },
                        { label: 'Employee', value: 'employee' },
                        { label: 'Guest', value: 'guest' },
                      ],
                      admin: { width: '25%' },
                    },
                    enabledField,
                  ],
                },
              ],
            },
            {
              name: 'studentLevels',
              type: 'array',
              label: 'Academic Levels (UG / PG / Research)',
              labels: { singular: 'Level', plural: 'Levels' },
              fields: simpleOptionFields(),
            },
            {
              name: 'grievanceLevels',
              type: 'array',
              labels: { singular: 'Grievance Level', plural: 'Grievance Levels' },
              fields: simpleOptionFields(),
            },
            {
              name: 'grievancePriorities',
              type: 'array',
              labels: { singular: 'Grievance Priority', plural: 'Grievance Priorities' },
              fields: simpleOptionFields(),
            },
          ],
        },
        {
          label: 'Colleges',
          fields: [
            {
              name: 'colleges',
              type: 'array',
              label: 'College / Institution options',
              labels: { singular: 'College', plural: 'Colleges' },
              admin: { initCollapsed: true },
              fields: simpleOptionFields(),
            },
          ],
        },
        {
          label: 'Organization Units',
          fields: [
            {
              name: 'organizationUnits',
              type: 'array',
              label: 'Organization Units / Departments / Branches',
              labels: { singular: 'Unit', plural: 'Units' },
              admin: {
                initCollapsed: true,
                description:
                  'Students see units offering their selected academic level. Employees and guests see every enabled unit.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'code', type: 'text', required: true, maxLength: OPTION_VALUE_MAX, validate: validateOptionValue, admin: { width: '15%' } },
                    { name: 'label', type: 'text', required: true, maxLength: OPTION_LABEL_MAX, validate: validateOptionLabel, admin: { width: '45%' } },
                    {
                      name: 'studentLevels',
                      type: 'text',
                      admin: {
                        width: '25%',
                        description: 'e.g. UG,PG,RESEARCH — blank = administrative unit',
                      },
                    },
                    enabledField,
                  ],
                },
              ],
            },
          ],
        },
        {
          label: 'Grievance Categories',
          fields: [
            {
              name: 'categoryGroups',
              type: 'array',
              label: 'Groups',
              labels: { singular: 'Group', plural: 'Groups' },
              admin: { initCollapsed: true },
              fields: [
                ...simpleOptionFields(),
                {
                  name: 'memberTypes',
                  type: 'text',
                  admin: {
                    description: 'Member type values this group applies to, comma separated (e.g. 12). Blank = all.',
                  },
                },
              ],
            },
            {
              name: 'categories',
              type: 'array',
              label: 'Categories',
              labels: { singular: 'Category', plural: 'Categories' },
              admin: { initCollapsed: true },
              fields: [
                ...simpleOptionFields(),
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'groupValue',
                      type: 'text',
                      admin: { width: '50%', description: 'Value of the group it belongs to' },
                    },
                    {
                      name: 'memberTypes',
                      type: 'text',
                      admin: {
                        width: '50%',
                        description: 'Member type values, comma separated. Blank = all.',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: 'OTP & Attachments',
          fields: [
            {
              name: 'otp',
              type: 'group',
              label: 'Email OTP Verification',
              fields: [
                {
                  name: 'enabled',
                  type: 'checkbox',
                  label: 'Require email OTP before submission',
                  defaultValue: true,
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'expiryMinutes',
                      type: 'number',
                      defaultValue: 10,
                      min: 1,
                      admin: { width: '50%' },
                    },
                    {
                      name: 'resendCooldownSeconds',
                      type: 'number',
                      defaultValue: 60,
                      min: 0,
                      admin: { width: '50%' },
                    },
                  ],
                },
                text('sendButtonLabel', 'Send Button Label', 'Get OTP'),
                text('verifyButtonLabel', 'Verify Button Label', 'Verify OTP'),
                text('otpFieldLabel', 'OTP Field Label', 'Enter Email OTP'),
                text('verifiedMessage', 'Verified Message'),
                text('emailSubject', 'OTP Email Subject'),
                { name: 'emailIntro', type: 'textarea', label: 'OTP Email Intro' },
              ],
            },
            {
              name: 'attachments',
              type: 'group',
              label: 'Supporting Document',
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'maxSizeMB',
                      type: 'number',
                      defaultValue: 10,
                      min: 1,
                      max: 50,
                      label: 'Max Size per File (MB)',
                      admin: { width: '25%' },
                    },
                    {
                      name: 'maxFiles',
                      type: 'number',
                      label: 'Max Files',
                      defaultValue: 1,
                      min: 1,
                      max: 10,
                      admin: {
                        width: '25%',
                        description: 'How many documents an applicant may attach (1–10).',
                      },
                    },
                    {
                      name: 'allowedExtensions',
                      type: 'text',
                      defaultValue: 'jpg,jpeg,pdf,png',
                      admin: {
                        width: '50%',
                        description: 'Comma separated. Supported: pdf, jpg, jpeg, png.',
                      },
                    },
                  ],
                },
              ],
            },
            {
              name: 'buttons',
              type: 'group',
              label: 'Buttons & Success Message',
              fields: [
                text('submitLabel', 'Submit Label', 'Submit Grievance'),
                text('resetLabel', 'Reset Label', 'Cancel / Reset'),
                text('successHeading', 'Success Heading'),
                { name: 'successMessage', type: 'textarea' },
              ],
            },
          ],
        },
        {
          label: 'Notifications',
          fields: [
            {
              name: 'notifications',
              type: 'group',
              admin: {
                description: 'Use {{ref}} in subjects for the reference number.',
              },
              fields: [
                {
                  name: 'recipients',
                  type: 'array',
                  label: 'Grievance Recipients',
                  labels: { singular: 'Recipient', plural: 'Recipients' },
                  admin: {
                    description:
                      'Every new grievance is emailed to the active addresses in this list, and only these. It starts with the Super Admin email(s); add or remove addresses as needed.',
                  },
                  fields: [
                    {
                      type: 'row',
                      fields: [
                        { name: 'email', type: 'email', required: true, admin: { width: '45%' } },
                        { name: 'name', type: 'text', admin: { width: '40%' } },
                        {
                          name: 'active',
                          type: 'checkbox',
                          defaultValue: true,
                          admin: { width: '15%' },
                        },
                      ],
                    },
                  ],
                },
                {
                  name: 'recipientsInitialized',
                  type: 'checkbox',
                  defaultValue: false,
                  admin: { hidden: true },
                },
                text('adminAlertSubject', 'New Grievance Email Subject'),
                {
                  name: 'sendApplicantConfirmation',
                  type: 'checkbox',
                  label: 'Email a confirmation to the applicant',
                  defaultValue: true,
                },
                text('confirmationSubject', 'Confirmation Subject'),
                {
                  name: 'sendStatusUpdateEmail',
                  type: 'checkbox',
                  label: 'Email the applicant when status or remarks change',
                  defaultValue: true,
                },
              ],
            },
          ],
        },
        {
          label: 'UI Labels',
          fields: [
            {
              name: 'ui',
              type: 'group',
              label: 'Buttons, placeholders & messages',
              fields: [
                text('selectPlaceholder', 'Generic select placeholder'),
                text('otherSpecifyLabel', '"Other" selected: label of the specify box'),
                text('otherSpecifyPlaceholder', '"Other" selected: placeholder of the specify box'),
                text('changeEmailLabel', 'Change email'),
                text('otpPlaceholder', 'OTP placeholder'),
                text('sendingLabel', 'Sending…'),
                text('verifyingLabel', 'Verifying…'),
                text('verifyReminderPrefix', 'Verify reminder (before button name)'),
                text('verifyReminderSuffix', 'Verify reminder (after button name)'),
                text('devOtpNote', 'Test-mode OTP note (shown when SMTP is not configured)'),
                text('hasUploadYesLabel', 'Upload: Yes'),
                text('hasUploadNoLabel', 'Upload: No'),
                text('removeFileLabel', 'Remove file'),
                text('refNumberLabel', 'Reference number label'),
                text('copyRefLabel', 'Copy reference'),
                text('copiedRefLabel', 'Copied'),
                text('trackBtnLabel', 'Track grievance button'),
                text('submitAnotherLabel', 'Submit another'),
                text('trackRefLabel', 'Tracking: reference label'),
                text('trackRefPlaceholder', 'Tracking: reference placeholder'),
                text('trackEmailLabel', 'Tracking: email label'),
                text('trackEmailPlaceholder', 'Tracking: email placeholder'),
                text('checkStatusLabel', 'Tracking: check button'),
                text('checkingLabel', 'Tracking: checking…'),
                text('remarksHeading', 'Tracking: remarks heading'),
                text('sidebarHeading', 'Sidebar heading'),
                text('sidebarSubtitle', 'Sidebar subtitle'),
              ],
            },
          ],
        },
      ],
    },
  ],
}
