import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { getGrievanceSettings, sendSubmissionEmails } from '@/grievance/server'
import { normalizeEmail, readVerifiedEmail } from '@/grievance/otp'
import {
  BUILT_IN_FIELD_KEYS,
  HARD_MAX,
  cleanText,
  validateFieldValue,
  NO_SPECIFY_KEYS,
  OTHER_TEXT_MAX,
  isFieldVisible,
  isOtherOption,
  otherKey,
  splitList,
  type MemberKind,
} from '@/grievance/types'

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/
const TEXT_TYPES = new Set(['text', 'tel', 'email', 'textarea'])

/** File signatures for the types the upload collection accepts. */
const SIGNATURES: Record<string, { mime: string; check: (b: Buffer) => boolean }> = {
  pdf: { mime: 'application/pdf', check: (b) => b.subarray(0, 4).toString('latin1') === '%PDF' },
  png: {
    mime: 'image/png',
    check: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  jpg: { mime: 'image/jpeg', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
}

class ValidationError extends Error {}

export async function POST(req: NextRequest) {
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid form submission.' }, { status: 400 })
  }

  try {
    const payload = await getPayload({ config })
    const settings = await getGrievanceSettings(payload)

    // Raw single-line value with control characters removed and spaces collapsed.
    const str = (key: string) => {
      const v = form.get(key)
      return typeof v === 'string' ? cleanText(v, false) : ''
    }

    /* ---------- member type decides which fields apply ---------- */
    const memberTypeValue = str('memberType')
    const memberType = settings.memberTypes.find(
      (m) => m.enabled !== false && m.value === memberTypeValue,
    )
    if (!memberType) throw new ValidationError('Please select a valid Member Type.')
    const kind: MemberKind = memberType.kind

    const hasUpload = str('hasUpload')
    const visible = settings.fields.filter((f) => isFieldVisible(f, kind, hasUpload))
    const fieldByKey = new Map(visible.map((f) => [f.key, f]))
    const label = (key: string, fallback: string) => fieldByKey.get(key)?.label || fallback

    /* ---------- clean + type-check every field the applicant could see ---------- */
    const values = new Map<string, string>()
    for (const field of visible) {
      if (field.fieldType === 'file') continue
      const raw = form.get(field.key)
      let value =
        typeof raw === 'string' ? cleanText(raw, field.fieldType === 'textarea') : ''
      if (field.key === 'contactNo') value = value.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '')
      if (field.key === 'email') value = normalizeEmail(value)

      if (field.required && !value) throw new ValidationError(`${field.label} is required.`)
      if (TEXT_TYPES.has(field.fieldType)) {
        const problem = validateFieldValue(field, value)
        if (problem) throw new ValidationError(problem)
      } else if (value.length > HARD_MAX.text || /[<>]/.test(value)) {
        // Dropdown values are also checked against their option lists below.
        throw new ValidationError(`Please select a valid ${field.label}.`)
      }
      values.set(field.key, value)
    }

    const get = (key: string) => values.get(key) || ''

    /* ---------- format checks ---------- */
    // Email is needed for OTP and tracking even if an admin hides or re-types the field.
    const email = get('email') || normalizeEmail(str('email'))
    if (!EMAIL_RE.test(email) || email.length > 254) {
      throw new ValidationError('Please enter a valid Email ID.')
    }

    const contactNo = get('contactNo')

    const applicantName = get('applicantName')
    if (!applicantName) throw new ValidationError("Applicant's Name is required.")

    /* ---------- option checks ---------- */
    const enabled = <T extends { enabled?: boolean | null }>(list: T[]) =>
      list.filter((o) => o.enabled !== false)

    const studentLevel = get('studentLevel')
    if (studentLevel && !enabled(settings.studentLevels).some((l) => l.value === studentLevel)) {
      throw new ValidationError('Please select a valid academic level.')
    }

    const collegeValue = get('college')
    const college = collegeValue
      ? enabled(settings.colleges).find((c) => c.value === collegeValue)
      : undefined
    if (collegeValue && !college) throw new ValidationError('Please select a valid College / Institution.')

    const ouKey = kind === 'student' ? 'studentOu' : 'departmentOu'
    const ouCode = get(ouKey)
    const ou = ouCode
      ? enabled(settings.organizationUnits).find(
          (u) =>
            u.code === ouCode &&
            (kind !== 'student' || !studentLevel || splitList(u.studentLevels).includes(studentLevel)),
        )
      : undefined
    if (ouCode && !ou) throw new ValidationError(`Please select a valid ${label(ouKey, 'Organization Unit')}.`)

    const appliesTo = (memberTypes?: string | null) => {
      const list = splitList(memberTypes)
      return list.length === 0 || list.includes(memberType.value)
    }

    const groupValue = get('categoryGroup')
    const group = groupValue
      ? enabled(settings.categoryGroups).find((g) => g.value === groupValue && appliesTo(g.memberTypes))
      : undefined
    if (groupValue && !group) throw new ValidationError('Please select a valid Group.')

    const categoryValue = get('category')
    const category = categoryValue
      ? enabled(settings.categories).find(
          (c) =>
            c.value === categoryValue &&
            appliesTo(c.memberTypes) &&
            (!groupValue || c.groupValue === groupValue),
        )
      : undefined
    if (categoryValue && !category) throw new ValidationError('Please select a valid Grievance Category.')
    const categoryGroup =
      group ||
      (category?.groupValue
        ? settings.categoryGroups.find(
            (g) => g.value === category.groupValue && appliesTo(g.memberTypes),
          )
        : undefined)

    const levelValue = get('grievanceLevel')
    const level = levelValue
      ? enabled(settings.grievanceLevels).find((l) => l.value === levelValue)
      : undefined
    if (levelValue && !level) throw new ValidationError('Please select a valid Grievance Level.')

    const priorityValue = get('grievancePriority')
    const priority = priorityValue
      ? enabled(settings.grievancePriorities).find((p) => p.value === priorityValue)
      : undefined
    if (priorityValue && !priority) throw new ValidationError('Please select a valid Grievance Priority.')

    if (fieldByKey.has('hasUpload') && hasUpload && !['yes', 'no'].includes(hasUpload)) {
      throw new ValidationError('Please choose whether to upload a supporting document.')
    }

    /* ---------- "Other" options: the user must specify ---------- */
    const specify = (key: string, optionLabel: string | undefined): string => {
      if (!optionLabel) return ''
      if (NO_SPECIFY_KEYS.has(key) || !fieldByKey.has(key) || !isOtherOption(optionLabel)) {
        return optionLabel
      }
      const text = str(otherKey(key))
      const name = label(key, key)
      if (!text) throw new ValidationError(`Please specify the details for ${name}.`)
      const problem = validateFieldValue(
        { key: otherKey(key), label: `Details for ${name}`, fieldType: 'text', inputFormat: 'plain_text', maxLength: OTHER_TEXT_MAX },
        text,
      )
      if (problem) throw new ValidationError(problem)
      return `${optionLabel} — ${text}`
    }

    const memberTypeLabel = specify('memberType', memberType.label)
    const collegeLabel = specify('college', college?.label)
    const studentLevelLabel = specify(
      'studentLevel',
      settings.studentLevels.find((l) => l.value === studentLevel)?.label || studentLevel,
    )
    const ouLabel = specify(ouKey, ou?.label)
    const categoryLabel = specify('category', category?.label)
    const levelLabel = specify('grievanceLevel', level?.label)
    const priorityLabel = specify('grievancePriority', priority?.label)

    /* ---------- custom fields added in the admin panel ---------- */
    const builtIn = new Set<string>(BUILT_IN_FIELD_KEYS)
    const customData: Record<string, string> = {}
    for (const field of visible) {
      if (builtIn.has(field.key) || field.fieldType === 'file') continue
      let value = get(field.key)
      if (!value) continue
      if (field.fieldType === 'select' || field.fieldType === 'searchable-select') {
        const options = (field.options || '')
          .split('\n')
          .map((o) => o.trim())
          .filter(Boolean)
        if (options.length && !options.includes(value)) {
          throw new ValidationError(`Please select a valid ${field.label}.`)
        }
        value = specify(field.key, value)
      }
      customData[field.label || field.key] = value
    }

    /* ---------- declaration + OTP ---------- */
    const declarationAccepted = str('declaration') === 'true'
    if (settings.requireDeclaration && !declarationAccepted) {
      throw new ValidationError('Please accept the declaration to continue.')
    }

    let emailVerified = false
    if (settings.otp.enabled) {
      const verifiedEmail = await readVerifiedEmail(str('verifiedToken'))
      if (!verifiedEmail || verifiedEmail !== email) {
        throw new ValidationError('Please verify your Email ID with the OTP before submitting.')
      }
      emailVerified = true
    }

    /* ---------- attachments ---------- */
    const files: { data: Buffer; mimetype: string; name: string; size: number }[] = []
    const docField = fieldByKey.get('document')
    if (docField && hasUpload === 'yes') {
      const picked = form.getAll('document').filter((f): f is File => f instanceof File && f.size > 0)
      if (!picked.length) throw new ValidationError(`Please attach the ${docField.label}.`)
      const maxFiles = Math.min(10, Math.max(1, Number(settings.attachments.maxFiles) || 1))
      if (picked.length > maxFiles) {
        throw new ValidationError(`You can attach at most ${maxFiles} file${maxFiles > 1 ? 's' : ''}.`)
      }
      const maxBytes = (Number(settings.attachments.maxSizeMB) || 10) * 1024 * 1024
      const allowed = splitList(settings.attachments.allowedExtensions.toLowerCase())
      for (const file of picked) {
        if (file.size > maxBytes) {
          throw new ValidationError(`"${file.name}" is larger than ${settings.attachments.maxSizeMB} MB.`)
        }
        const ext = (file.name.split('.').pop() || '').toLowerCase()
        const sig = SIGNATURES[ext]
        if (!allowed.includes(ext) || !sig) {
          throw new ValidationError(
            `Only ${allowed.map((a) => a.toUpperCase()).join(', ')} files are allowed.`,
          )
        }
        const data = Buffer.from(await file.arrayBuffer())
        if (!sig.check(data)) {
          throw new ValidationError(`The content of "${file.name}" does not match its type.`)
        }
        const safeBase =
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9_-]+/g, '-')
            .slice(0, 60) || 'document'
        files.push({ data, mimetype: sig.mime, name: `${safeBase}.${ext}`, size: file.size })
      }
    }

    /* ---------- save ---------- */
    const referenceNumber = await nextReferenceNumber(payload, settings.referencePrefix)

    const documentIds: number[] = []
    const removeUploaded = async () => {
      for (const id of documentIds) {
        await payload.delete({ collection: 'grievance-documents', id }).catch(() => {})
      }
    }
    for (const fileData of files) {
      try {
        const uploaded = await payload.create({
          collection: 'grievance-documents',
          data: { referenceNumber },
          file: fileData,
        })
        documentIds.push(uploaded.id)
      } catch (err) {
        await removeUploaded()
        // Payload inspects the file (e.g. a corrupt PDF) and rejects it with a 400.
        if ((err as { status?: number })?.status === 400) {
          throw new ValidationError(
            `"${fileData.name}" could not be read. Please upload a valid, unprotected file.`,
          )
        }
        throw err
      }
    }

    const studentFields = kind === 'student'
    const record = {
      referenceNumber,
      status: 'submitted' as const,
      emailVerified,
      memberType: memberType.value,
      memberTypeLabel,
      memberId: get('memberId'),
      rollNo: studentFields ? get('rollNo') : '',
      applicantName,
      contactNo,
      email,
      address: get('address'),
      programme: studentFields ? get('programme') : '',
      college: collegeLabel,
      studentLevel: studentLevelLabel,
      organizationUnit: ouLabel,
      organizationUnitCode: ou?.code || '',
      categoryGroupLabel: categoryGroup?.label || '',
      category: category?.value || '',
      categoryLabel,
      grievanceLevel: levelLabel,
      grievancePriority: priorityLabel,
      description: get('description'),
      solution: get('solution'),
    }
    try {
      await payload.create({
        collection: 'grievances',
        data: {
          ...record,
          documents: documentIds.length ? documentIds : undefined,
          customData: Object.keys(customData).length ? customData : undefined,
          declarationAccepted,
        },
      })
    } catch (err) {
      await removeUploaded()
      throw err
    }

    // Every field the applicant saw, in form order, for the recipients' email.
    const recordByKey: Record<string, string> = {
      memberType: memberTypeLabel,
      college: collegeLabel,
      studentLevel: studentLevelLabel,
      studentOu: ouLabel,
      departmentOu: ouLabel,
      categoryGroup: categoryGroup?.label || '',
      category: categoryLabel,
      grievanceLevel: levelLabel,
      grievancePriority: priorityLabel,
      contactNo,
      email,
      hasUpload: hasUpload === 'yes' ? 'Yes' : hasUpload === 'no' ? 'No' : '',
      document: files.length
        ? `${files.map((f) => f.name).join(', ')} (attached in admin panel)`
        : '',
    }
    const allDetails: [string, string][] = visible
      .map((f): [string, string] => [
        f.label,
        recordByKey[f.key] ?? customData[f.label || f.key] ?? get(f.key),
      ])
      .filter(([, v]) => Boolean(v))

    void sendSubmissionEmails(payload, settings, {
      referenceNumber,
      applicantName,
      email,
      memberTypeLabel,
      categoryLabel,
      status: 'submitted',
      description: get('description'),
      allDetails,
    })

    return NextResponse.json({ success: true, referenceNumber })
  } catch (err) {
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    console.error('Grievance submit error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}

/** PREFIX-YYYY-NNNN-RRR, e.g. DU-GRV-2026-0001-123 (sequence per year + random suffix). */
async function nextReferenceNumber(
  payload: Awaited<ReturnType<typeof getPayload>>,
  prefixSetting: string,
): Promise<string> {
  const prefix = (prefixSetting || 'DU-GRV').trim().replace(/[^A-Za-z0-9-]/g, '') || 'DU-GRV'
  const year = new Date().getFullYear()
  const { totalDocs } = await payload.count({
    collection: 'grievances',
    where: { referenceNumber: { like: `${prefix}-${year}-` } },
  })
  for (let attempt = 0; attempt < 5; attempt++) {
    const seq = String(totalDocs + 1 + attempt).padStart(4, '0')
    const suffix = String(Math.floor(Math.random() * 900) + 100)
    const ref = `${prefix}-${year}-${seq}-${suffix}`
    const { totalDocs: exists } = await payload.count({
      collection: 'grievances',
      where: { referenceNumber: { equals: ref } },
    })
    if (!exists) return ref
  }
  return `${prefix}-${year}-${Date.now()}`
}
