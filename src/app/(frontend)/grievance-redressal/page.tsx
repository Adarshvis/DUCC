import React from 'react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import config from '@/payload.config'
import PageBanner from '../components/PageBanner'
import { getGrievanceSettings, toPublicConfig } from '@/grievance/server'
import GrievancePortal from './GrievancePortal'

// Admin edits to fields and options must show up immediately.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Student Grievance Redressal',
  description:
    'Register academic, examination, admission, fee, hostel or administrative grievances online and track their status.',
}

export default async function StudentsGrievanceRedressalPage() {
  const payload = await getPayload({ config })
  const settings = await getGrievanceSettings(payload)
  const publicConfig = toPublicConfig(settings)

  return (
    <div className="cms-page-shell">
      <PageBanner
        title={publicConfig.pageHeading}
        eyebrow={publicConfig.kicker}
        description={publicConfig.intro}
      />
      <GrievancePortal config={publicConfig} />
    </div>
  )
}
