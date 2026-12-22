'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Copy, Info, MailCheck, Paperclip, X } from 'lucide-react'
import type { GrievanceFieldDef, PublicGrievanceConfig } from '@/grievance/types'
import {
  NO_SPECIFY_KEYS,
  OTHER_TEXT_MAX,
  countWords,
  filterTyping,
  inputModeFor,
  effectiveRules,
  validateFieldValue,
  isFieldVisible,
  isOtherOption,
  otherKey,
  splitList,
} from '@/grievance/types'
import SearchableSelect, { type ComboOption } from './SearchableSelect'

interface Props {
  config: PublicGrievanceConfig
  onTrack: (referenceNumber: string, email: string) => void
}

type Values = Record<string, string>

export default function RegisterForm({ config, onTrack }: Props) {
  const { ui, otp: otpCfg } = config
  const [values, setValues] = useState<Values>({})
  const [files, setFiles] = useState<File[]>([])
  const [declaration, setDeclaration] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [reference, setReference] = useState('')
  const [copied, setCopied] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const formTop = useRef<HTMLDivElement>(null)

  // OTP state
  const [otpToken, setOtpToken] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [devOtp, setDevOtp] = useState('')
  const [verifiedToken, setVerifiedToken] = useState('')
  const [verifiedEmail, setVerifiedEmail] = useState('')
  const [otpBusy, setOtpBusy] = useState<'' | 'sending' | 'verifying'>('')
  const [otpMsg, setOtpMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  // Until a member type is chosen the form shows the Student layout (as the original portal does).
  const memberType =
    config.memberTypes.find((m) => m.value === values.memberType) ??
    config.memberTypes.find((m) => m.kind === 'student')
  const memberKind = memberType?.kind ?? null
  const hasUpload = values.hasUpload || ''

  const visibleFields = useMemo(
    () => config.fields.filter((f) => isFieldVisible(f, memberKind, hasUpload)),
    [config.fields, memberKind, hasUpload],
  )

  const emailVerified =
    !otpCfg.enabled ||
    (verifiedToken !== '' && verifiedEmail === (values.email || '').trim().toLowerCase())

  /* ---------------- option sources ---------------- */
  const appliesToMember = (list?: string | null) => {
    const ids = splitList(list)
    return ids.length === 0 || (!!memberType && ids.includes(memberType.value))
  }

  function optionsFor(field: GrievanceFieldDef): ComboOption[] {
    switch (field.key) {
      case 'memberType':
        return config.memberTypes
      case 'studentLevel':
        return config.studentLevels
      case 'college':
        return config.colleges
      case 'studentOu': {
        const level = values.studentLevel
        return config.organizationUnits
          .filter((u) => {
            const levels = splitList(u.studentLevels)
            return levels.length > 0 && (!level || levels.includes(level))
          })
          .map((u) => ({ value: u.code, label: u.label }))
      }
      case 'departmentOu':
        return config.organizationUnits.map((u) => ({ value: u.code, label: u.label }))
      case 'categoryGroup':
        return memberType ? config.categoryGroups.filter((g) => appliesToMember(g.memberTypes)) : []
      case 'category':
        return memberType
          ? config.categories.filter(
              (c) =>
                appliesToMember(c.memberTypes) &&
                (!values.categoryGroup || c.groupValue === values.categoryGroup),
            )
          : []
      case 'grievanceLevel':
        return config.grievanceLevels
      case 'grievancePriority':
        return config.grievancePriorities
      case 'hasUpload':
        return [
          { value: 'no', label: ui.hasUploadNoLabel },
          { value: 'yes', label: ui.hasUploadYesLabel },
        ]
      default:
        return (field.options || '')
          .split('\n')
          .map((o) => o.trim())
          .filter(Boolean)
          .map((o) => ({ value: o, label: o }))
    }
  }

  /* ---------------- updates ---------------- */
  function setValue(key: string, value: string) {
    setValues((prev) => {
      const next = { ...prev, [key]: value }
      const drop = (k: string) => {
        delete next[k]
        delete next[otherKey(k)]
      }
      // A new choice invalidates the "please specify" text of the old one.
      if (prev[key] !== value) delete next[otherKey(key)]
      if (key === 'memberType') {
        // Options depend on member type
        drop('categoryGroup')
        drop('category')
        drop('studentOu')
        drop('departmentOu')
      }
      if (key === 'studentLevel') drop('studentOu')
      if (key === 'categoryGroup' && value && prev.category) {
        const cat = config.categories.find((c) => c.value === prev.category)
        if (cat?.groupValue !== value) drop('category')
      }
      return next
    })
    if (key === 'hasUpload' && value !== 'yes') clearFile()
  }

  function clearFile() {
    setFiles([])
    if (fileInput.current) fileInput.current.value = ''
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }

  /** True when the chosen option of this dropdown is an "Other" option. */
  function needsSpecify(f: GrievanceFieldDef): boolean {
    if (f.fieldType !== 'select' && f.fieldType !== 'searchable-select') return false
    if (NO_SPECIFY_KEYS.has(f.key) || !values[f.key]) return false
    const chosen = optionsFor(f).find((o) => o.value === values[f.key])
    return isOtherOption(chosen?.label)
  }

  // Reset is only useful once something has been entered.
  const isDirty =
    Object.values(values).some((v) => v && v.trim() !== '') ||
    files.length > 0 ||
    declaration ||
    !!otpToken ||
    !!verifiedToken ||
    !!error

  function resetAll() {
    setFieldErrors({})
    setValues({})
    clearFile()
    setDeclaration(false)
    setError('')
    setOtpToken('')
    setOtpCode('')
    setDevOtp('')
    setVerifiedToken('')
    setVerifiedEmail('')
    setOtpMsg(null)
  }

  /* ---------------- OTP ---------------- */
  async function sendOtp() {
    const email = (values.email || '').trim()
    setOtpMsg(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setOtpMsg({ kind: 'error', text: 'Please enter a valid email address first.' })
      return
    }
    setOtpBusy('sending')
    try {
      const res = await fetch('/api/grievance-portal/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.retryAfter) setCooldown(data.retryAfter)
        setOtpMsg({ kind: 'error', text: data.error || 'Could not send OTP.' })
        return
      }
      setOtpToken(data.otpToken)
      setDevOtp(data.devOtp || '')
      setOtpCode('')
      setCooldown(data.cooldownSeconds || otpCfg.resendCooldownSeconds)
      setOtpMsg({
        kind: 'info',
        text: `An OTP has been sent to ${email}. It is valid for ${otpCfg.expiryMinutes} minutes.`,
      })
    } catch {
      setOtpMsg({ kind: 'error', text: 'Network error. Please try again.' })
    } finally {
      setOtpBusy('')
    }
  }

  async function verify() {
    setOtpMsg(null)
    setOtpBusy('verifying')
    try {
      const res = await fetch('/api/grievance-portal/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpToken, otp: otpCode }),
      })
      const data = await res.json()
      if (!res.ok) {
        setOtpMsg({ kind: 'error', text: data.error || 'Verification failed.' })
        return
      }
      setVerifiedToken(data.verifiedToken)
      setVerifiedEmail(data.email)
      setOtpToken('')
      setDevOtp('')
      setOtpMsg(null)
    } catch {
      setOtpMsg({ kind: 'error', text: 'Network error. Please try again.' })
    } finally {
      setOtpBusy('')
    }
  }

  function changeEmail() {
    setVerifiedToken('')
    setVerifiedEmail('')
    setOtpToken('')
    setOtpCode('')
    setDevOtp('')
    setOtpMsg(null)
  }

  /* ---------------- per-field type checks ---------------- */
  const TEXT_TYPES = ['text', 'tel', 'email', 'textarea']

  /** Rules for the "please specify" box under an "Other" option. */
  const specifyField = (f: GrievanceFieldDef): GrievanceFieldDef => ({
    ...f,
    key: otherKey(f.key),
    label: `${ui.otherSpecifyLabel} (${f.label})`,
    fieldType: 'text',
    inputFormat: 'plain_text',
    minLength: null,
    maxLength: OTHER_TEXT_MAX,
    maxWords: null,
  })

  function checkField(f: GrievanceFieldDef, value = values[f.key] || ''): string {
    if (!value.trim()) return f.required ? `${f.label} is required.` : ''
    return validateFieldValue(f, value)
  }

  function setFieldError(key: string, message: string) {
    setFieldErrors((prev) => {
      if ((prev[key] || '') === message) return prev
      const next = { ...prev }
      if (message) next[key] = message
      else delete next[key]
      return next
    })
  }

  /** Typing: strip disallowed characters; re-check live once the field has shown an error. */
  function typeInto(f: GrievanceFieldDef, raw: string) {
    const value = filterTyping(f, raw)
    setValue(f.key, value)
    if (fieldErrors[f.key]) setFieldError(f.key, checkField(f, value))
  }

  const blurCheck = (f: GrievanceFieldDef) => () => setFieldError(f.key, checkField(f))

  function textProps(f: GrievanceFieldDef) {
    const { maxLength, minLength } = effectiveRules(f)
    return {
      maxLength,
      minLength: minLength || undefined,
      inputMode: inputModeFor(f),
      onBlur: blurCheck(f),
      'aria-invalid': fieldErrors[f.key] ? true : undefined,
      'aria-describedby': fieldErrors[f.key] ? `grv-${f.key}-error` : undefined,
    }
  }

  /* ---------------- submit ---------------- */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    // Type-check every visible text field (and "Other" boxes) before sending.
    const errors: Record<string, string> = {}
    for (const f of visibleFields) {
      if (TEXT_TYPES.includes(f.fieldType)) {
        const problem = checkField(f)
        if (problem) errors[f.key] = problem
      }
      if (needsSpecify(f)) {
        const sf = { ...specifyField(f), required: true }
        const problem = checkField(sf)
        if (problem) errors[sf.key] = problem
      }
    }
    setFieldErrors(errors)
    const firstKey = Object.keys(errors)[0]
    if (firstKey) {
      setError(errors[firstKey])
      document.getElementById(`grv-${firstKey}`)?.focus()
      return
    }
    if (!emailVerified) {
      setError(`Please verify your Email ID using "${otpCfg.sendButtonLabel}" before submitting.`)
      return
    }
    if (config.requireDeclaration && !declaration) {
      setError('Please accept the declaration to continue.')
      return
    }

    const body = new FormData()
    for (const f of visibleFields) {
      if (f.fieldType === 'file') continue
      body.append(f.key, values[f.key] || '')
      if (needsSpecify(f)) body.append(otherKey(f.key), (values[otherKey(f.key)] || '').trim())
    }
    if (hasUpload === 'yes') for (const f of files) body.append('document', f)
    body.append('declaration', String(declaration))
    body.append('verifiedToken', verifiedToken)

    setSubmitting(true)
    try {
      const res = await fetch('/api/grievance-portal/submit', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Submission failed.')
        formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
      setReference(data.referenceNumber)
      formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  /* ---------------- success ---------------- */
  if (reference) {
    const email = (values.email || '').trim()
    return (
      <div ref={formTop} className="text-center py-8">
        <CheckCircle2 className="w-14 h-14 mx-auto mb-4" style={{ color: 'var(--cms-primary, #4B2E83)' }} />
        <h3 className="ducc-heading text-2xl font-bold" style={{ color: 'var(--cms-secondary, #1A103D)' }}>
          {config.buttons.successHeading}
        </h3>
        <p className="mt-3 max-w-lg mx-auto opacity-80">{config.buttons.successMessage}</p>
        <div
          className="mt-6 inline-flex flex-col items-center gap-1 px-6 py-4 rounded-xl"
          style={{ background: 'var(--cms-muted-bg, #F8F4FF)' }}
        >
          <span className="text-xs font-semibold uppercase tracking-wider opacity-70">{ui.refNumberLabel}</span>
          <span className="text-xl font-bold tracking-wide" style={{ color: 'var(--cms-primary, #4B2E83)' }}>
            {reference}
          </span>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            className="grv-btn grv-btn--ghost"
            onClick={async () => {
              await navigator.clipboard?.writeText(reference).catch(() => {})
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }}
          >
            <Copy className="w-4 h-4" /> {copied ? ui.copiedRefLabel : ui.copyRefLabel}
          </button>
          {config.showTrackerTab && (
            <button type="button" className="grv-btn grv-btn--primary" onClick={() => onTrack(reference, email)}>
              {ui.trackBtnLabel}
            </button>
          )}
          <button
            type="button"
            className="grv-btn grv-btn--ghost"
            onClick={() => {
              setReference('')
              resetAll()
            }}
          >
            {ui.submitAnotherLabel}
          </button>
        </div>
      </div>
    )
  }

  /* ---------------- field rendering ---------------- */
  function renderControl(f: GrievanceFieldDef) {
    const id = `grv-${f.key}`
    const value = values[f.key] || ''
    const common = {
      id,
      name: f.key,
      required: f.required,
      placeholder: f.placeholder || undefined,
      className: 'grv-control',
    }

    if (f.key === 'email') {
      return renderEmail(f)
    }

    switch (f.fieldType) {
      case 'textarea': {
        const words = countWords(value)
        const over = !!f.maxWords && words > f.maxWords
        return (
          <>
            <textarea
              {...common}
              {...textProps(f)}
              value={value}
              aria-invalid={over || !!fieldErrors[f.key] || undefined}
              onChange={(e) => typeInto(f, e.target.value)}
            />
            {f.maxWords ? (
              <p className="grv-help text-right" style={over ? { color: '#dc2626', opacity: 1 } : undefined}>
                {words} / {f.maxWords} words
              </p>
            ) : null}
          </>
        )
      }
      // Every dropdown uses the same searchable combobox (as College / Institution).
      case 'select':
      case 'searchable-select': {
        const specifyId = `grv-${otherKey(f.key)}`
        return (
          <>
            <SearchableSelect
              id={id}
              name={f.key}
              value={value}
              options={optionsFor(f)}
              onChange={(v) => setValue(f.key, v)}
              placeholder={f.placeholder || ui.selectPlaceholder}
              required={f.required}
            />
            {needsSpecify(f) && (
              <div className="mt-2">
                <label htmlFor={specifyId} className="grv-label text-xs">
                  {ui.otherSpecifyLabel}
                  <span className="grv-req" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id={specifyId}
                  name={otherKey(f.key)}
                  className="grv-control"
                  required
                  autoFocus
                  {...textProps(specifyField(f))}
                  placeholder={ui.otherSpecifyPlaceholder}
                  value={values[otherKey(f.key)] || ''}
                  onChange={(e) => typeInto(specifyField(f), e.target.value)}
                />
                <FieldError id={otherKey(f.key)} message={fieldErrors[otherKey(f.key)]} />
              </div>
            )}
          </>
        )
      }
      case 'file':
        return renderFile(f)
      default:
        return (
          <input
            {...common}
            {...textProps(f)}
            type={f.fieldType === 'tel' ? 'tel' : 'text'}
            autoComplete={f.key === 'applicantName' ? 'name' : f.key === 'contactNo' ? 'tel-national' : undefined}
            value={value}
            onChange={(e) => typeInto(f, e.target.value)}
          />
        )
    }
  }

  function renderEmail(f: GrievanceFieldDef) {
    const value = values.email || ''
    const locked = otpCfg.enabled && (emailVerified || !!otpToken)
    return (
      <div>
        <div className="flex gap-2">
          <input
            id={`grv-${f.key}`}
            name={f.key}
            type="email"
            required={f.required}
            placeholder={f.placeholder || undefined}
            className="grv-control"
            {...textProps(f)}
            autoComplete="email"
            value={value}
            readOnly={locked}
            onChange={(e) => typeInto(f, e.target.value.trim())}
          />
          {otpCfg.enabled &&
            (emailVerified ? (
              <button type="button" className="grv-btn grv-btn--ghost" onClick={changeEmail}>
                {ui.changeEmailLabel}
              </button>
            ) : (
              <button
                type="button"
                className="grv-btn grv-btn--primary"
                disabled={otpBusy !== '' || cooldown > 0 || !value}
                onClick={sendOtp}
              >
                {otpBusy === 'sending'
                  ? ui.sendingLabel
                  : cooldown > 0
                    ? `${otpCfg.sendButtonLabel} (${cooldown}s)`
                    : otpCfg.sendButtonLabel}
              </button>
            ))}
        </div>

        {otpCfg.enabled && emailVerified && (
          <p className="mt-2 text-sm flex items-center gap-1.5 text-green-700">
            <MailCheck className="w-4 h-4" /> {otpCfg.verifiedMessage}
          </p>
        )}

        {otpCfg.enabled && !emailVerified && otpToken && (
          <div className="mt-3">
            <label htmlFor="grv-otp" className="grv-label">
              {otpCfg.otpFieldLabel}
            </label>
            <div className="flex gap-2">
              <input
                id="grv-otp"
                className="grv-control"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder={ui.otpPlaceholder}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (otpCode.length === 6) verify()
                  }
                }}
              />
              <button
                type="button"
                className="grv-btn grv-btn--primary"
                disabled={otpCode.length !== 6 || otpBusy !== ''}
                onClick={verify}
              >
                {otpBusy === 'verifying' ? ui.verifyingLabel : otpCfg.verifyButtonLabel}
              </button>
            </div>
            <button type="button" className="mt-1 text-xs underline opacity-70" onClick={changeEmail}>
              {ui.changeEmailLabel}
            </button>
          </div>
        )}

        {devOtp && (
          <p className="mt-2 text-xs px-3 py-2 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            {ui.devOtpNote} <strong className="tracking-widest">{devOtp}</strong>
          </p>
        )}
        {otpMsg && (
          <p
            className={`mt-2 text-xs ${otpMsg.kind === 'error' ? 'text-red-600' : 'opacity-75'}`}
            role={otpMsg.kind === 'error' ? 'alert' : 'status'}
          >
            {otpMsg.text}
          </p>
        )}
      </div>
    )
  }

  function renderFile(f: GrievanceFieldDef) {
    const exts = splitList(config.attachments.allowedExtensions)
    const maxFiles = Math.max(1, Number(config.attachments.maxFiles) || 1)
    const canAddMore = files.length < maxFiles
    return (
      <div className="space-y-2">
        {files.map((file, i) => (
          <div key={`${file.name}-${i}`} className="grv-control flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 truncate">
              <Paperclip className="w-4 h-4 shrink-0" />
              <span className="truncate">{file.name}</span>
              <span className="opacity-60 shrink-0">({(file.size / 1024 / 1024).toFixed(2)} MB)</span>
            </span>
            <button type="button" className="text-xs flex items-center gap-1 text-red-600" onClick={() => removeFile(i)}>
              <X className="w-3.5 h-3.5" /> {ui.removeFileLabel}
            </button>
          </div>
        ))}
        <input
          ref={fileInput}
          id={`grv-${f.key}`}
          name={f.key}
          type="file"
          multiple={maxFiles > 1}
          required={files.length === 0}
          accept={exts.map((x) => `.${x}`).join(',')}
          className={canAddMore ? 'grv-control' : 'hidden'}
          onChange={(e) => {
            const picked = Array.from(e.target.files || [])
            e.target.value = ''
            setError('')
            if (!picked.length) return
            for (const p of picked) {
              const ext = (p.name.split('.').pop() || '').toLowerCase()
              if (!exts.includes(ext)) {
                setError(`Only ${exts.map((x) => x.toUpperCase()).join(', ')} files are allowed.`)
                return
              }
              if (p.size > config.attachments.maxSizeMB * 1024 * 1024) {
                setError(`Each file must be smaller than ${config.attachments.maxSizeMB} MB.`)
                return
              }
            }
            const next = [...files, ...picked]
            if (next.length > maxFiles) {
              setError(`You can attach at most ${maxFiles} file${maxFiles > 1 ? 's' : ''}.`)
              return
            }
            setFiles(next)
          }}
        />
        {maxFiles > 1 && (
          <p className="text-xs opacity-70">
            {files.length} of {maxFiles} files attached
          </p>
        )}
      </div>
    )
  }

  return (
    <div ref={formTop}>
      {config.infoBanner && (
        <div
          className="mb-6 flex gap-3 px-4 py-3 rounded-lg text-sm"
          style={{ background: 'var(--cms-muted-bg, #F8F4FF)' }}
        >
          <Info className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--cms-primary, #4B2E83)' }} />
          <span>{config.infoBanner}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-6 px-4 py-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate={false}>
        <div className="grid md:grid-cols-2 gap-x-5 gap-y-5">
          {visibleFields.map((f) => (
            <div key={f.key} className={f.width === 'full' || f.fieldType === 'textarea' ? 'md:col-span-2' : ''}>
              <label htmlFor={`grv-${f.key}`} className="grv-label">
                {f.label}
                {(f.required || (f.fieldType === 'file' && hasUpload === 'yes')) && (
                  <span className="grv-req" aria-hidden="true">
                    *
                  </span>
                )}
              </label>
              {renderControl(f)}
              <FieldError id={f.key} message={fieldErrors[f.key]} />
              {f.helpText && <p className="grv-help">{f.helpText}</p>}
            </div>
          ))}
        </div>

        {config.declarationText && (
          <label className="mt-6 flex items-start gap-3 text-sm cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 w-4 h-4 shrink-0"
              style={{ accentColor: 'var(--cms-primary, #4B2E83)' }}
              checked={declaration}
              required={config.requireDeclaration}
              onChange={(e) => setDeclaration(e.target.checked)}
            />
            <span>
              {config.declarationText}
              {config.requireDeclaration && (
                <span className="grv-req" aria-hidden="true">
                  *
                </span>
              )}
            </span>
          </label>
        )}

        {otpCfg.enabled && !emailVerified && (
          <p className="mt-6 text-sm px-4 py-3 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
            {ui.verifyReminderPrefix} <strong>{otpCfg.sendButtonLabel}</strong> {ui.verifyReminderSuffix}
          </p>
        )}

        <div className="mt-8 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="grv-btn grv-btn--ghost"
            onClick={resetAll}
            disabled={submitting || !isDirty}
            title={isDirty ? undefined : 'Nothing to reset yet'}
          >
            {config.buttons.resetLabel}
          </button>
          <button type="submit" className="grv-btn grv-btn--primary" disabled={submitting || !emailVerified}>
            {submitting ? 'Submitting…' : config.buttons.submitLabel}
          </button>
        </div>
      </form>
    </div>
  )
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={`grv-${id}-error`} role="alert" className="mt-1 text-xs text-red-600">
      {message}
    </p>
  )
}
