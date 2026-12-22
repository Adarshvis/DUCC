'use client'

import React, { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import type { PublicGrievanceConfig } from '@/grievance/types'

interface TrackResult {
  referenceNumber: string
  applicantName: string
  status: string
  statusLabel: string
  memberType?: string
  category?: string
  organizationUnit?: string
  submittedAt: string
  updatedAt: string
  remarks: string
  history: { status: string; statusLabel: string; remarks: string; changedAt: string }[]
}

const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  submitted: { bg: '#e0e7ff', fg: '#3730a3' },
  under_review: { bg: '#fef3c7', fg: '#92400e' },
  forwarded: { bg: '#e0f2fe', fg: '#075985' },
  in_progress: { bg: '#fef3c7', fg: '#92400e' },
  resolved: { bg: '#dcfce7', fg: '#166534' },
  rejected: { bg: '#fee2e2', fg: '#991b1b' },
  closed: { bg: '#e5e7eb', fg: '#374151' },
}

const formatDate = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

interface Props {
  config: PublicGrievanceConfig
  initial?: { referenceNumber: string; email: string } | null
}

export default function TrackForm({ config, initial }: Props) {
  const { ui } = config
  const [ref, setRef] = useState(initial?.referenceNumber || '')
  const [email, setEmail] = useState(initial?.email || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<TrackResult | null>(null)

  async function lookup(referenceNumber: string, mail: string) {
    setError('')
    setResult(null)
    setLoading(true)
    try {
      const res = await fetch('/api/grievance-portal/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referenceNumber, email: mail }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Could not fetch status.')
        return
      }
      setResult(data)
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Coming straight from a successful submission: look it up immediately.
  useEffect(() => {
    if (initial?.referenceNumber && initial.email) {
      setRef(initial.referenceNumber)
      setEmail(initial.email)
      lookup(initial.referenceNumber, initial.email)
    }
  }, [initial])

  const colors = result ? STATUS_COLORS[result.status] || STATUS_COLORS.closed : null

  return (
    <div>
      {config.trackerIntro && <p className="mb-6 text-sm opacity-80">{config.trackerIntro}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          lookup(ref.trim(), email.trim())
        }}
        className="grid md:grid-cols-2 gap-5"
      >
        <div>
          <label htmlFor="grv-track-ref" className="grv-label">
            {ui.trackRefLabel}
            <span className="grv-req" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="grv-track-ref"
            className="grv-control uppercase"
            required
            placeholder={ui.trackRefPlaceholder}
            value={ref}
            onChange={(e) => setRef(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="grv-track-email" className="grv-label">
            {ui.trackEmailLabel}
            <span className="grv-req" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="grv-track-email"
            type="email"
            className="grv-control"
            required
            placeholder={ui.trackEmailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="md:col-span-2 flex justify-end">
          <button type="submit" className="grv-btn grv-btn--primary" disabled={loading}>
            <Search className="w-4 h-4" />
            {loading ? ui.checkingLabel : ui.checkStatusLabel}
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="mt-6 px-4 py-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
          {error}
        </div>
      )}

      {result && colors && (
        <div className="mt-8 rounded-xl p-6" style={{ background: 'var(--cms-muted-bg, #F8F4FF)' }} aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider opacity-70">{ui.refNumberLabel}</p>
              <p className="text-lg font-bold" style={{ color: 'var(--cms-primary, #4B2E83)' }}>
                {result.referenceNumber}
              </p>
            </div>
            <span
              className="px-3 py-1.5 rounded-full text-sm font-semibold"
              style={{ background: colors.bg, color: colors.fg }}
            >
              {result.statusLabel}
            </span>
          </div>

          <dl className="mt-5 grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {[
              ['Applicant', result.applicantName],
              ['Member Type', result.memberType],
              ['Category', result.category],
              ['Organization Unit', result.organizationUnit],
              ['Submitted On', formatDate(result.submittedAt)],
              ['Last Updated', formatDate(result.updatedAt)],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="opacity-60">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
          </dl>

          <div className="mt-6">
            <h4 className="font-semibold text-sm mb-1">{ui.remarksHeading}</h4>
            <p className="text-sm whitespace-pre-wrap opacity-90">{result.remarks || '—'}</p>
          </div>

          {result.history.length > 0 && (
            <ol className="mt-6 border-l-2 pl-5 space-y-4" style={{ borderColor: 'var(--cms-primary, #4B2E83)' }}>
              {[...result.history].reverse().map((h, i) => (
                <li key={i} className="relative">
                  <span
                    className="absolute -left-[27px] top-1 w-3 h-3 rounded-full"
                    style={{ background: 'var(--cms-primary, #4B2E83)' }}
                  />
                  <p className="text-sm font-semibold">{h.statusLabel}</p>
                  <p className="text-xs opacity-60">{formatDate(h.changedAt)}</p>
                  {h.remarks && <p className="text-sm mt-1 whitespace-pre-wrap opacity-90">{h.remarks}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}
