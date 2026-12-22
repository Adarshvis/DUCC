'use client'

import React, { useState } from 'react'
import { ExternalLink, FileText, Search } from 'lucide-react'
import type { PublicGrievanceConfig } from '@/grievance/types'
import RegisterForm from './RegisterForm'
import TrackForm from './TrackForm'

type Tab = 'register' | 'track'

export default function GrievancePortal({ config }: { config: PublicGrievanceConfig }) {
  const [tab, setTab] = useState<Tab>('register')
  const [trackInitial, setTrackInitial] = useState<{ referenceNumber: string; email: string } | null>(
    null,
  )

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'register', label: config.sectionHeading, icon: <FileText className="w-4 h-4" /> },
    ...(config.showTrackerTab
      ? [{ id: 'track' as Tab, label: config.trackerHeading, icon: <Search className="w-4 h-4" /> }]
      : []),
  ]

  return (
    <section className="py-12 px-4 md:px-6">
      <div className="max-w-7xl mx-auto grid lg:grid-cols-[minmax(0,1fr)_320px] gap-8 items-start">
        <div className="grv-card overflow-visible">
          <div
            role="tablist"
            aria-label="Grievance options"
            className="flex flex-wrap border-b px-4 md:px-6"
            style={{ borderColor: 'color-mix(in srgb, var(--cms-text, #1A103D) 10%, transparent)' }}
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                id={`grv-tab-${t.id}`}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                aria-controls={`grv-panel-${t.id}`}
                className="grv-tab inline-flex items-center gap-2"
                onClick={() => setTab(t.id)}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-5 md:p-8">
            <div
              id="grv-panel-register"
              role="tabpanel"
              aria-labelledby="grv-tab-register"
              hidden={tab !== 'register'}
            >
              <RegisterForm
                config={config}
                onTrack={(referenceNumber, email) => {
                  setTrackInitial({ referenceNumber, email })
                  setTab('track')
                }}
              />
            </div>
            {config.showTrackerTab && (
              <div id="grv-panel-track" role="tabpanel" aria-labelledby="grv-tab-track" hidden={tab !== 'track'}>
                <TrackForm config={config} initial={trackInitial} />
              </div>
            )}
          </div>
        </div>

        {config.helpLinks.length > 0 && (
          <aside className="grv-card p-6 lg:sticky lg:top-24">
            <h2 className="ducc-heading text-lg font-bold" style={{ color: 'var(--cms-secondary, #1A103D)' }}>
              {config.ui.sidebarHeading}
            </h2>
            {config.ui.sidebarSubtitle && <p className="mt-1 text-sm opacity-70">{config.ui.sidebarSubtitle}</p>}
            <ul className="mt-5 space-y-3">
              {config.helpLinks.map((link, i) => (
                <li key={i}>
                  <a
                    href={link.url}
                    target={link.newTab ? '_blank' : undefined}
                    rel={link.newTab ? 'noopener noreferrer' : undefined}
                    className="group block rounded-lg p-3 transition-colors hover:bg-[var(--cms-muted-bg,#F8F4FF)]"
                  >
                    <span
                      className="flex items-start justify-between gap-2 text-sm font-semibold"
                      style={{ color: 'var(--cms-primary, #4B2E83)' }}
                    >
                      {link.label}
                      {link.newTab && <ExternalLink className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-60" />}
                    </span>
                    {link.note && <span className="block text-xs mt-1 opacity-70">{link.note}</span>}
                    {link.newTab && <span className="sr-only">(opens in a new tab)</span>}
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </section>
  )
}
