/**
 * Shared shapes for the Student Grievance Redressal feature.
 * Used by the admin global, the API routes and the public form.
 */

export type GrievanceFieldType =
  | 'text'
  | 'tel'
  | 'email'
  | 'textarea'
  | 'select'
  | 'searchable-select'
  | 'file'

export type GrievanceVisibleFor =
  | 'all'
  | 'student_only'
  | 'non_student'
  | 'employee_and_student'
  | 'when_upload_yes'

export type MemberKind = 'student' | 'employee' | 'guest'

/** Keys with built-in behaviour (option source / storage column). Any other key is a custom field. */
export const BUILT_IN_FIELD_KEYS = [
  'memberType',
  'memberId',
  'rollNo',
  'applicantName',
  'contactNo',
  'email',
  'address',
  'programme',
  'college',
  'studentLevel',
  'studentOu',
  'departmentOu',
  'categoryGroup',
  'category',
  'grievanceLevel',
  'grievancePriority',
  'description',
  'solution',
  'hasUpload',
  'document',
] as const

export type BuiltInFieldKey = (typeof BUILT_IN_FIELD_KEYS)[number]

/** What characters a text field accepts. */
export type InputFormat =
  | 'any'
  | 'plain_text'
  | 'person_name'
  | 'id_code'
  | 'digits'
  | 'mobile'
  | 'email'

export const INPUT_FORMATS: { value: InputFormat; label: string }[] = [
  { value: 'any', label: 'Free text (no < > or control characters)' },
  { value: 'plain_text', label: 'Plain text: letters, digits, spaces, . , ( ) & / - : \' "' },
  { value: 'person_name', label: "Person name: letters, spaces, . ' -" },
  { value: 'id_code', label: 'ID / code: letters, digits, / -' },
  { value: 'digits', label: 'Digits only' },
  { value: 'mobile', label: '10-digit Indian mobile number' },
  { value: 'email', label: 'Email address' },
]

interface FormatRule {
  test: (v: string) => boolean
  message: string
  /** Characters allowed while typing (others are stripped as the user types) */
  allowChar?: RegExp
  inputMode?: 'text' | 'numeric' | 'email' | 'tel'
}

const FORMAT_RULES: Record<InputFormat, FormatRule> = {
  any: { test: () => true, message: '' },
  plain_text: {
    test: (v) => /^[\p{L}\p{M}\p{N}\s.,()&/:'"+-]+$/u.test(v),
    message: 'can only contain letters, digits, spaces and . , ( ) & / - : \' "',
  },
  person_name: {
    test: (v) => /^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u.test(v),
    message: "can only contain letters, spaces and . ' -",
    allowChar: /[\p{L}\p{M}\s.'-]/u,
  },
  id_code: {
    test: (v) => /^[A-Za-z0-9][A-Za-z0-9/-]*$/.test(v),
    message: 'can only contain letters, digits, / and - (no spaces)',
    allowChar: /[A-Za-z0-9/-]/,
  },
  digits: { test: (v) => /^\d+$/.test(v), message: 'must contain digits only', allowChar: /\d/, inputMode: 'numeric' },
  mobile: {
    test: (v) => /^[6-9]\d{9}$/.test(v),
    message: 'must be a valid 10-digit mobile number starting with 6, 7, 8 or 9',
    allowChar: /\d/,
    inputMode: 'tel',
  },
  email: {
    test: (v) => /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v),
    message: 'must be a valid email address',
    inputMode: 'email',
  },
}

/** Sensible defaults for built-in fields when the admin has not chosen a format. */
export const DEFAULT_FIELD_RULES: Record<
  string,
  { inputFormat: InputFormat; minLength?: number; maxLength: number }
> = {
  memberId: { inputFormat: 'id_code', minLength: 3, maxLength: 30 },
  rollNo: { inputFormat: 'id_code', minLength: 3, maxLength: 30 },
  applicantName: { inputFormat: 'person_name', minLength: 2, maxLength: 100 },
  contactNo: { inputFormat: 'mobile', maxLength: 10 },
  email: { inputFormat: 'email', maxLength: 254 },
  address: { inputFormat: 'any', maxLength: 500 },
  programme: { inputFormat: 'plain_text', minLength: 2, maxLength: 150 },
  description: { inputFormat: 'any', minLength: 10, maxLength: 3000 },
  solution: { inputFormat: 'any', maxLength: 3000 },
}

/** Hard ceilings that apply whatever the admin configures. */
export const HARD_MAX = { text: 300, textarea: 5000 } as const

export function effectiveRules(field: Pick<GrievanceFieldDef, 'key' | 'fieldType' | 'inputFormat' | 'minLength' | 'maxLength'>) {
  const d = DEFAULT_FIELD_RULES[field.key]
  const ceiling = field.fieldType === 'textarea' ? HARD_MAX.textarea : HARD_MAX.text
  const typeDefault: InputFormat =
    field.fieldType === 'email' ? 'email' : field.fieldType === 'tel' ? 'mobile' : 'any'
  const inputFormat = (field.inputFormat || d?.inputFormat || typeDefault) as InputFormat
  const maxLength = Math.min(field.maxLength || d?.maxLength || ceiling, ceiling)
  const minLength = Math.min(field.minLength || d?.minLength || 0, maxLength)
  return { inputFormat, minLength, maxLength, rule: FORMAT_RULES[inputFormat] || FORMAT_RULES.any }
}

/** Remove control characters and collapse runs of spaces (keeps line breaks in textareas). */
export function cleanText(value: string, multiline: boolean): string {
  const noControl = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
  return multiline
    ? noControl.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    : noControl.replace(/\s+/g, ' ').trim()
}

/**
 * Check one text value against its field's rules. Returns an error message or '' when valid.
 * Used by the browser form and, identically, by the submit API.
 */
export function validateFieldValue(
  field: Pick<GrievanceFieldDef, 'key' | 'label' | 'fieldType' | 'inputFormat' | 'minLength' | 'maxLength' | 'maxWords'>,
  raw: string,
): string {
  const value = cleanText(raw, field.fieldType === 'textarea')
  if (!value) return ''
  const { minLength, maxLength, rule } = effectiveRules(field)
  if (/[<>]/.test(value)) return `${field.label} must not contain < or > characters.`
  if (value.length > maxLength) return `${field.label} must be at most ${maxLength} characters.`
  if (value.length < minLength) return `${field.label} must be at least ${minLength} characters.`
  if (!rule.test(value)) return `${field.label} ${rule.message}.`
  if (field.maxWords && countWords(value) > field.maxWords) {
    return `${field.label} must not exceed ${field.maxWords} words.`
  }
  return ''
}

/** Strip characters the format never allows, as the user types. */
export function filterTyping(
  field: Pick<GrievanceFieldDef, 'key' | 'fieldType' | 'inputFormat' | 'minLength' | 'maxLength'>,
  value: string,
): string {
  const { rule, maxLength } = effectiveRules(field)
  let next = value.replace(/[<>]/g, '')
  if (rule.allowChar) next = [...next].filter((ch) => rule.allowChar!.test(ch)).join('')
  return next.slice(0, maxLength)
}

export function inputModeFor(field: Pick<GrievanceFieldDef, 'key' | 'fieldType' | 'inputFormat' | 'minLength' | 'maxLength'>) {
  return effectiveRules(field).rule.inputMode
}

export interface GrievanceFieldDef {
  key: string
  label: string
  enabled: boolean
  required: boolean
  fieldType: GrievanceFieldType
  visibleFor: GrievanceVisibleFor
  width: 'half' | 'full'
  placeholder?: string | null
  helpText?: string | null
  maxWords?: number | null
  inputFormat?: InputFormat | null
  minLength?: number | null
  maxLength?: number | null
  /** Only for custom select fields: one option per line */
  options?: string | null
}

export interface SimpleOption {
  value: string
  label: string
  enabled?: boolean | null
}

export interface MemberTypeOption extends SimpleOption {
  kind: MemberKind
}

export interface OrganizationUnitOption {
  code: string
  label: string
  /** Comma separated student levels. Empty = administrative unit (shown to non-students only). */
  studentLevels?: string | null
  enabled?: boolean | null
}

export interface CategoryGroupOption extends SimpleOption {
  /** Comma separated member type values */
  memberTypes?: string | null
}

export interface CategoryOption extends SimpleOption {
  groupValue?: string | null
  memberTypes?: string | null
}

export interface HelpLink {
  label: string
  url: string
  newTab?: boolean | null
  note?: string | null
}

export interface GrievanceUiLabels {
  otherSpecifyLabel: string
  otherSpecifyPlaceholder: string
  changeEmailLabel: string
  otpPlaceholder: string
  sendingLabel: string
  verifyingLabel: string
  selectPlaceholder: string
  hasUploadYesLabel: string
  hasUploadNoLabel: string
  removeFileLabel: string
  refNumberLabel: string
  copyRefLabel: string
  copiedRefLabel: string
  trackBtnLabel: string
  submitAnotherLabel: string
  trackRefLabel: string
  trackRefPlaceholder: string
  trackEmailLabel: string
  trackEmailPlaceholder: string
  checkStatusLabel: string
  checkingLabel: string
  remarksHeading: string
  sidebarHeading: string
  sidebarSubtitle: string
  devOtpNote: string
  verifyReminderPrefix: string
  verifyReminderSuffix: string
}

/** Everything the public page needs. Never contains notification e-mail addresses. */
export interface PublicGrievanceConfig {
  pageHeading: string
  kicker: string
  intro: string
  sectionHeading: string
  infoBanner: string
  declarationText: string
  requireDeclaration: boolean
  showTrackerTab: boolean
  trackerHeading: string
  trackerIntro: string
  fields: GrievanceFieldDef[]
  memberTypes: MemberTypeOption[]
  studentLevels: SimpleOption[]
  colleges: SimpleOption[]
  organizationUnits: OrganizationUnitOption[]
  categoryGroups: CategoryGroupOption[]
  categories: CategoryOption[]
  grievanceLevels: SimpleOption[]
  grievancePriorities: SimpleOption[]
  helpLinks: HelpLink[]
  otp: {
    enabled: boolean
    expiryMinutes: number
    resendCooldownSeconds: number
    sendButtonLabel: string
    verifyButtonLabel: string
    otpFieldLabel: string
    verifiedMessage: string
  }
  attachments: { maxSizeMB: number; maxFiles: number; allowedExtensions: string }
  buttons: {
    submitLabel: string
    resetLabel: string
    successHeading: string
    successMessage: string
  }
  ui: GrievanceUiLabels
}

export const GRIEVANCE_STATUSES = [
  { label: 'Submitted', value: 'submitted' },
  { label: 'Under Review', value: 'under_review' },
  { label: 'Forwarded to Concerned Unit', value: 'forwarded' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Resolved', value: 'resolved' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'Closed', value: 'closed' },
] as const

export type GrievanceStatus = (typeof GRIEVANCE_STATUSES)[number]['value']

export function statusLabel(value: string | null | undefined): string {
  return GRIEVANCE_STATUSES.find((s) => s.value === value)?.label || value || ''
}

/** Split a comma separated list ("12, 11") into trimmed values. */
export function splitList(value: string | null | undefined): string[] {
  return (value || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}

/** Decide whether a field applies to the chosen member type / upload choice. */
export function isFieldVisible(
  field: Pick<GrievanceFieldDef, 'enabled' | 'visibleFor'>,
  memberKind: MemberKind | null,
  hasUpload: string,
): boolean {
  if (!field.enabled) return false
  switch (field.visibleFor) {
    case 'all':
      return true
    case 'student_only':
      return memberKind === 'student'
    case 'non_student':
      return memberKind === 'employee' || memberKind === 'guest'
    case 'employee_and_student':
      return memberKind === 'student' || memberKind === 'employee'
    case 'when_upload_yes':
      return hasUpload === 'yes'
    default:
      return true
  }
}

/** An option such as "Other", "Any Other", "General / Other" asks the user to specify. */
export function isOtherOption(label: string | null | undefined): boolean {
  return /\bothers?\b/i.test(label || '')
}

/** Form key holding the "please specify" text for a dropdown field. */
export const otherKey = (fieldKey: string) => `${fieldKey}__other`

export const OTHER_TEXT_MAX = 200

/** Dropdowns that are only filters and never stored, so they never ask to specify. */
export const NO_SPECIFY_KEYS = new Set(['categoryGroup', 'hasUpload'])

export function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}
