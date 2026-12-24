import type { Payload } from 'payload'
import { isMailConfigured, sendMail } from '@/lib/mailer'
import defaults from './defaults.json'
import type {
  CategoryGroupOption,
  CategoryOption,
  GrievanceFieldDef,
  GrievanceUiLabels,
  HelpLink,
  MemberTypeOption,
  OrganizationUnitOption,
  PublicGrievanceConfig,
  SimpleOption,
} from './types'
import { statusLabel } from './types'

type Defaults = typeof defaults

export interface GrievanceRecipient {
  email: string
  name?: string | null
  active?: boolean | null
}

/** Full settings, including server-only notification settings. */
export type GrievanceSettingsData = PublicGrievanceConfig & {
  referencePrefix: string
  otp: PublicGrievanceConfig['otp'] & { emailSubject: string; emailIntro: string }
  notifications: Defaults['notifications'] & {
    recipients: GrievanceRecipient[]
    recipientsInitialized: boolean
  }
}

/** Emails of every Super Admin user: the default grievance recipients. */
async function superAdminEmails(payload: Payload): Promise<string[]> {
  const { docs } = await payload.find({
    collection: 'users',
    where: { roles: { in: ['super_admin'] } },
    limit: 100,
    depth: 0,
    pagination: false,
  })
  return docs.map((u) => u.email).filter(Boolean)
}

type SettingsDoc = Record<string, unknown>

/** True when the global still needs the shared settings from defaults.json. */
function needsSeed(doc: SettingsDoc | null | undefined): boolean {
  return !doc?.seeded || !Array.isArray(doc.fields) || doc.fields.length === 0
}

/**
 * Write src/grievance/defaults.json (the shared settings committed to git) into the
 * grievance-settings global. Runs when the global is unseeded or has no fields, or always
 * with `force`. Recipient emails are per-database and are never overwritten.
 * Returns the saved document and whether it seeded.
 */
export async function seedGrievanceSettings(
  payload: Payload,
  { force = false }: { force?: boolean } = {},
): Promise<{ doc: SettingsDoc; seeded: boolean }> {
  const doc = (await payload.findGlobal({ slug: 'grievance-settings', depth: 0 })) as unknown as SettingsDoc
  if (!force && !needsSeed(doc)) return { doc, seeded: false }

  const current = (doc?.notifications || {}) as Record<string, unknown>
  const saved = (await payload.updateGlobal({
    slug: 'grievance-settings',
    data: {
      ...defaults,
      notifications: {
        ...defaults.notifications,
        recipients: Array.isArray(current.recipients) ? current.recipients : [],
        recipientsInitialized: Boolean(current.recipientsInitialized),
      },
      seeded: true,
    } as never,
    depth: 0,
  })) as unknown as SettingsDoc
  payload.logger.info('[Grievance] Settings and dropdown options loaded from src/grievance/defaults.json')
  return { doc: saved, seeded: true }
}

/**
 * Load the grievance-settings global, seeding it from defaults.json first if it is empty.
 */
export async function getGrievanceSettings(payload: Payload): Promise<GrievanceSettingsData> {
  let doc: SettingsDoc
  try {
    doc = (await seedGrievanceSettings(payload)).doc
  } catch (err) {
    payload.logger.error(`[Grievance] Could not seed default settings: ${String(err)}`)
    doc = (await payload.findGlobal({ slug: 'grievance-settings', depth: 0 })) as unknown as SettingsDoc
  }

  // First run: the Super Admin email(s) become the default grievance recipients.
  const notifications = (doc?.notifications || {}) as Record<string, unknown>
  if (doc?.seeded && !notifications.recipientsInitialized) {
    try {
      const existing = Array.isArray(notifications.recipients) ? notifications.recipients : []
      const emails = existing.length ? [] : await superAdminEmails(payload)
      doc = (await payload.updateGlobal({
        slug: 'grievance-settings',
        data: {
          notifications: {
            ...notifications,
            recipients: existing.length
              ? existing
              : emails.map((email) => ({ email, name: 'Super Admin', active: true })),
            recipientsInitialized: true,
          },
        } as never,
        depth: 0,
      })) as unknown as Record<string, unknown>
      payload.logger.info(`[Grievance] Default grievance recipients set (${emails.length})`)
    } catch (err) {
      payload.logger.error(`[Grievance] Could not set default recipients: ${String(err)}`)
    }
  }

  return normalize(doc)
}

/** Fill gaps with defaults so a half-configured global never breaks the page. */
function normalize(doc: Record<string, unknown>): GrievanceSettingsData {
  const pick = <K extends keyof Defaults>(key: K): Defaults[K] => {
    const value = doc?.[key as string]
    if (value === null || value === undefined || value === '') return defaults[key]
    return value as Defaults[K]
  }
  const list = <T>(key: keyof Defaults): T[] => {
    const value = doc?.[key as string]
    return (Array.isArray(value) ? value : (defaults[key] as unknown[])) as T[]
  }
  const group = <K extends 'otp' | 'attachments' | 'buttons' | 'notifications' | 'ui'>(key: K) => {
    const value = (doc?.[key] || {}) as Record<string, unknown>
    const merged: Record<string, unknown> = { ...defaults[key] }
    for (const [k, v] of Object.entries(value)) {
      if (v !== null && v !== undefined && v !== '') merged[k] = v
    }
    // Booleans may legitimately be false
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'boolean') merged[k] = v
    }
    return merged as Defaults[K]
  }

  const bool = (key: 'requireDeclaration' | 'showTrackerTab') =>
    typeof doc?.[key] === 'boolean' ? (doc[key] as boolean) : defaults[key]

  return {
    pageHeading: pick('pageHeading'),
    kicker: pick('kicker'),
    intro: pick('intro'),
    sectionHeading: pick('sectionHeading'),
    infoBanner: pick('infoBanner'),
    declarationText: pick('declarationText'),
    requireDeclaration: bool('requireDeclaration'),
    showTrackerTab: bool('showTrackerTab'),
    trackerHeading: pick('trackerHeading'),
    trackerIntro: pick('trackerIntro'),
    referencePrefix: pick('referencePrefix'),
    fields: list<GrievanceFieldDef>('fields').map(stripId),
    memberTypes: list<MemberTypeOption>('memberTypes').map(stripId),
    studentLevels: list<SimpleOption>('studentLevels').map(stripId),
    colleges: list<SimpleOption>('colleges').map(stripId),
    organizationUnits: list<OrganizationUnitOption>('organizationUnits').map(stripId),
    categoryGroups: list<CategoryGroupOption>('categoryGroups').map(stripId),
    categories: list<CategoryOption>('categories').map(stripId),
    grievanceLevels: list<SimpleOption>('grievanceLevels').map(stripId),
    grievancePriorities: list<SimpleOption>('grievancePriorities').map(stripId),
    helpLinks: list<HelpLink>('helpLinks').map(stripId),
    otp: group('otp') as GrievanceSettingsData['otp'],
    attachments: group('attachments'),
    buttons: group('buttons'),
    notifications: {
      ...group('notifications'),
      recipients: (
        ((doc?.notifications as Record<string, unknown>)?.recipients as GrievanceRecipient[]) || []
      ).map(stripId),
      recipientsInitialized: Boolean(
        (doc?.notifications as Record<string, unknown>)?.recipientsInitialized,
      ),
    },
    ui: group('ui') as GrievanceUiLabels,
  }
}

function stripId<T>(row: T): T {
  if (row && typeof row === 'object' && 'id' in row) {
    const { id: _id, ...rest } = row as Record<string, unknown>
    return rest as T
  }
  return row
}

const isEnabled = (o: { enabled?: boolean | null }) => o.enabled !== false

/** The subset sent to the browser: enabled options only, no notification addresses. */
export function toPublicConfig(s: GrievanceSettingsData): PublicGrievanceConfig {
  return {
    pageHeading: s.pageHeading,
    kicker: s.kicker,
    intro: s.intro,
    sectionHeading: s.sectionHeading,
    infoBanner: s.infoBanner,
    declarationText: s.declarationText,
    requireDeclaration: s.requireDeclaration,
    showTrackerTab: s.showTrackerTab,
    trackerHeading: s.trackerHeading,
    trackerIntro: s.trackerIntro,
    fields: s.fields,
    memberTypes: s.memberTypes.filter(isEnabled),
    studentLevels: s.studentLevels.filter(isEnabled),
    colleges: s.colleges.filter(isEnabled),
    organizationUnits: s.organizationUnits.filter(isEnabled),
    categoryGroups: s.categoryGroups.filter(isEnabled),
    categories: s.categories.filter(isEnabled),
    grievanceLevels: s.grievanceLevels.filter(isEnabled),
    grievancePriorities: s.grievancePriorities.filter(isEnabled),
    helpLinks: s.helpLinks,
    otp: {
      enabled: s.otp.enabled,
      expiryMinutes: s.otp.expiryMinutes,
      resendCooldownSeconds: s.otp.resendCooldownSeconds,
      sendButtonLabel: s.otp.sendButtonLabel,
      verifyButtonLabel: s.otp.verifyButtonLabel,
      otpFieldLabel: s.otp.otpFieldLabel,
      verifiedMessage: s.otp.verifiedMessage,
    },
    attachments: s.attachments,
    buttons: s.buttons,
    ui: s.ui,
  }
}

/* ------------------------------------------------------------------ */
/* Email                                                               */
/* ------------------------------------------------------------------ */

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const withRef = (template: string, ref: string) => template.replace(/\{\{\s*ref\s*\}\}/g, ref)

/* Formal letter layout shared by every grievance email. */
const C = { ink: '#1f2937', muted: '#6b7280', line: '#d1d5db', brand: '#4B2E83', soft: '#f9fafb' }

interface Letterhead {
  institution: string
  office: string
}

function letterhead(settings: GrievanceSettingsData): Letterhead {
  const institution = (settings.kicker || '').split('·')[0].trim() || 'University of Delhi'
  return { institution, office: settings.pageHeading || 'Grievance Redressal' }
}

const formalDate = () =>
  new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })

const para = (html: string) =>
  `<p style="margin:0 0 14px;line-height:1.65;">${html}</p>`

function wrap(
  lh: Letterhead,
  title: string,
  body: string,
  opts: { salutation?: string; signOff?: boolean; reference?: string } = {},
): string {
  const { salutation, signOff = true, reference } = opts
  return `
  <div style="background:#eef0f3;padding:24px 12px;">
    <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid ${C.line};font-family:Georgia,'Times New Roman',serif;color:${C.ink};font-size:15px;">
      <div style="border-top:5px solid ${C.brand};padding:22px 32px 16px;text-align:center;border-bottom:1px solid ${C.line};">
        <div style="font-size:20px;font-weight:bold;letter-spacing:0.04em;color:${C.brand};text-transform:uppercase;">${escapeHtml(lh.institution)}</div>
        <div style="font-size:13px;color:${C.muted};margin-top:4px;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(lh.office)}</div>
      </div>
      <div style="padding:26px 32px 8px;">
        <table style="width:100%;font-size:13px;color:${C.muted};margin-bottom:18px;" cellpadding="0" cellspacing="0">
          <tr>
            <td>${reference ? `Ref. No.: <strong style="color:${C.ink};">${escapeHtml(reference)}</strong>` : ''}</td>
            <td style="text-align:right;">Date: ${escapeHtml(formalDate())}</td>
          </tr>
        </table>
        <div style="font-weight:bold;margin:0 0 18px;">Subject: ${escapeHtml(title)}</div>
        ${salutation ? para(escapeHtml(salutation)) : ''}
        ${body}
        ${
          signOff
            ? `<p style="margin:26px 0 4px;line-height:1.5;">Yours sincerely,</p>
               <p style="margin:0 0 22px;line-height:1.5;"><strong>${escapeHtml(lh.office)} Cell</strong><br/>${escapeHtml(lh.institution)}</p>`
            : ''
        }
      </div>
      <div style="background:${C.soft};border-top:1px solid ${C.line};padding:14px 32px;font-family:Arial,Helvetica,sans-serif;font-size:11.5px;color:${C.muted};line-height:1.6;">
        This is a system-generated communication from the ${escapeHtml(lh.institution)} grievance portal. Please do not reply to this email.
        Kindly quote the Reference Number in all future correspondence regarding this matter.
      </div>
    </div>
  </div>`
}

function rows(entries: [string, unknown][]): string {
  const cell = `padding:8px 12px;border:1px solid ${C.line};vertical-align:top;`
  return `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:4px 0 18px;" cellpadding="0" cellspacing="0">${entries
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="${cell}background:${C.soft};width:38%;font-weight:bold;">${escapeHtml(k)}</td><td style="${cell}white-space:pre-wrap;">${escapeHtml(v)}</td></tr>`,
    )
    .join('')}</table>`
}

export async function sendGrievanceOtpEmail(
  settings: GrievanceSettingsData,
  to: string,
  otp: string,
): Promise<void> {
  await sendMail({
    to,
    subject: settings.otp.emailSubject,
    html: wrap(
      letterhead(settings),
      'Verification of Email Address',
      para(escapeHtml(settings.otp.emailIntro)) +
        `<div style="margin:8px 0 18px;text-align:center;">
           <span style="display:inline-block;border:2px solid ${C.brand};color:${C.brand};font-family:'Courier New',monospace;font-size:28px;font-weight:bold;letter-spacing:0.35em;padding:12px 26px;">${escapeHtml(otp)}</span>
         </div>` +
        para(
          `This One-Time Password is valid for <strong>${settings.otp.expiryMinutes} minutes</strong> and may be used only once. Please do not share it with anyone. If you did not initiate this request, you may disregard this email.`,
        ),
      { salutation: 'Dear Applicant,' },
    ),
  })
}

export interface GrievanceEmailData {
  referenceNumber: string
  applicantName: string
  email: string
  memberTypeLabel?: string | null
  categoryLabel?: string | null
  status?: string | null
  remarks?: string | null
  description?: string | null
  /** Full field list (label, value) for the recipients' email */
  allDetails?: [string, string][]
}

/** Confirmation to the applicant + alert to admins. Never throws. */
export async function sendSubmissionEmails(
  payload: Payload,
  settings: GrievanceSettingsData,
  g: GrievanceEmailData,
): Promise<void> {
  if (!isMailConfigured()) return
  const n = settings.notifications
  const lh = letterhead(settings)
  const details = rows([
    ['Reference Number', g.referenceNumber],
    ['Applicant', g.applicantName],
    ['Member Type', g.memberTypeLabel],
    ['Category', g.categoryLabel],
    ['Status', statusLabel(g.status)],
  ])

  const jobs: Promise<void>[] = []
  if (n.sendApplicantConfirmation) {
    jobs.push(
      sendMail({
        to: g.email,
        subject: withRef(n.confirmationSubject, g.referenceNumber),
        html: wrap(
          lh,
          `Acknowledgement of Grievance — ${g.referenceNumber}`,
          para(
            `This is to acknowledge that your grievance has been duly registered on the ${escapeHtml(lh.institution)} grievance portal. The particulars of your submission are as follows:`,
          ) +
            details +
            para(
              'Your grievance will be examined by the concerned authority, and you will be informed by email of any change in its status. You may also track its progress on the portal using the Reference Number and the email address provided at the time of submission.',
            ),
          { salutation: `Dear ${g.applicantName},`, reference: g.referenceNumber },
        ),
      }),
    )
  }
  // Grievance details go only to the recipients configured in the admin panel.
  const recipients = [
    ...new Set(
      n.recipients
        .filter((r) => r.active !== false && r.email)
        .map((r) => r.email.trim().toLowerCase()),
    ),
  ]
  if (recipients.length === 0) {
    payload.logger.warn(
      `[Grievance] ${g.referenceNumber}: no active recipients in Grievance Form Settings → Notifications`,
    )
  }
  const adminHtml = wrap(
    lh,
    `New Grievance Received — ${g.referenceNumber}`,
    para(
      'A new grievance has been registered on the grievance portal. The details furnished by the applicant are given below for your perusal and necessary action:',
    ) +
      (g.allDetails?.length
        ? rows([['Reference Number', g.referenceNumber], ...g.allDetails])
        : details + rows([['Description', g.description]])) +
      para(
        'Kindly review the grievance in the administration panel and update its status and official remarks. The applicant will be notified by email of each update.',
      ),
    { salutation: 'Sir / Madam,', reference: g.referenceNumber },
  )
  // One message per recipient so addresses are not exposed to each other.
  for (const to of recipients) {
    jobs.push(
      sendMail({ to, subject: withRef(n.adminAlertSubject, g.referenceNumber), html: adminHtml }),
    )
  }
  const results = await Promise.allSettled(jobs)
  for (const r of results) {
    if (r.status === 'rejected') payload.logger.error(`[Grievance] Email failed: ${String(r.reason)}`)
  }
}

const CLOSED_STATUSES = new Set(['resolved', 'rejected', 'closed'])

export async function sendStatusUpdateEmail(
  payload: Payload,
  g: GrievanceEmailData,
): Promise<void> {
  if (!isMailConfigured()) return
  try {
    const settings = await getGrievanceSettings(payload)
    if (!settings.notifications.sendStatusUpdateEmail) return
    await sendMail({
      to: g.email,
      subject: `Status Update: Grievance ${g.referenceNumber} — ${statusLabel(g.status)}`,
      html: wrap(
        letterhead(settings),
        `Status of Grievance — ${g.referenceNumber}`,
        para(
          `With reference to your grievance bearing Reference Number <strong>${escapeHtml(g.referenceNumber)}</strong>, this is to inform you that its status has been updated to <strong>${escapeHtml(statusLabel(g.status))}</strong>.`,
        ) +
          rows([
            ['Reference Number', g.referenceNumber],
            ['Current Status', statusLabel(g.status)],
            [settings.ui.remarksHeading, g.remarks],
          ]) +
          para(
            CLOSED_STATUSES.has(String(g.status))
              ? 'If you are not satisfied with the outcome, you may approach the appropriate appellate authority as per the applicable University regulations.'
              : 'You will be informed of any further developments. You may also track the status of your grievance on the portal at any time.',
          ),
        { salutation: `Dear ${g.applicantName || 'Applicant'},`, reference: g.referenceNumber },
      ),
    })
  } catch (err) {
    payload.logger.error(`[Grievance] Status email failed: ${String(err)}`)
  }
}
