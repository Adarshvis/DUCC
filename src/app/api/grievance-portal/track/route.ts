import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { normalizeEmail } from '@/grievance/otp'
import { statusLabel } from '@/grievance/types'

// Small in-memory throttle against reference-number guessing.
const hits = new Map<string, { count: number; reset: number }>()
const LIMIT = 20
const WINDOW_MS = 10 * 60 * 1000

function throttled(key: string): boolean {
  const now = Date.now()
  const entry = hits.get(key)
  if (!entry || entry.reset < now) {
    if (hits.size > 5000) hits.clear()
    hits.set(key, { count: 1, reset: now + WINDOW_MS })
    return false
  }
  entry.count++
  return entry.count > LIMIT
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
    if (throttled(ip)) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again in a few minutes.' },
        { status: 429 },
      )
    }

    const body = await req.json().catch(() => ({}))
    const referenceNumber = String(body?.referenceNumber || '').trim().toUpperCase()
    const email = normalizeEmail(String(body?.email || ''))

    if (!referenceNumber || !email) {
      return NextResponse.json(
        { error: 'Please enter the Reference Number and Email ID.' },
        { status: 400 },
      )
    }
    if (!/^[A-Z0-9][A-Z0-9-]{4,59}$/.test(referenceNumber)) {
      return NextResponse.json(
        { error: 'Reference Number can only contain letters, digits and hyphens (e.g. DU-GRV-2026-0001-123).' },
        { status: 400 },
      )
    }
    if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid Email ID.' }, { status: 400 })
    }

    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'grievances',
      where: {
        and: [{ referenceNumber: { equals: referenceNumber } }, { email: { equals: email } }],
      },
      limit: 1,
      depth: 0,
    })

    const g = docs[0]
    if (!g) {
      return NextResponse.json(
        { error: 'No grievance found for this Reference Number and Email ID.' },
        { status: 404 },
      )
    }

    return NextResponse.json({
      referenceNumber: g.referenceNumber,
      applicantName: g.applicantName,
      status: g.status,
      statusLabel: statusLabel(g.status),
      memberType: g.memberTypeLabel,
      category: g.categoryLabel,
      organizationUnit: g.organizationUnit,
      submittedAt: g.createdAt,
      updatedAt: g.updatedAt,
      remarks: g.remarks || '',
      history: (g.statusHistory || []).map((h) => ({
        status: h.status,
        statusLabel: statusLabel(h.status),
        remarks: h.remarks || '',
        changedAt: h.changedAt,
      })),
    })
  } catch (err) {
    console.error('Grievance track error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
