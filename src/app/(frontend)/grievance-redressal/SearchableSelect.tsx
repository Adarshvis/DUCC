'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'

export interface ComboOption {
  value: string
  label: string
}

interface Props {
  id: string
  name: string
  value: string
  options: ComboOption[]
  onChange: (value: string) => void
  placeholder?: string
  required?: boolean
  disabled?: boolean
  invalid?: boolean
}

const MAX_RENDERED = 200

export default function SearchableSelect({
  id,
  name,
  value,
  options,
  onChange,
  placeholder,
  required,
  disabled,
  invalid,
}: Props) {
  const listId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const selected = options.find((o) => o.value === value)
  const [query, setQuery] = useState(selected?.label || '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  // Keep the text in sync when the value is changed/reset from outside.
  useEffect(() => {
    setQuery(selected?.label || '')
  }, [selected?.label])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || q === selected?.label.toLowerCase()) return options
    return options.filter((o) => o.label.toLowerCase().includes(q))
  }, [options, query, selected?.label])

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  })

  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function close() {
    setOpen(false)
    setQuery(selected?.label || '')
  }

  function choose(option: ComboOption) {
    onChange(option.value)
    setQuery(option.label)
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, Math.min(filtered.length, MAX_RENDERED) - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      if (open && filtered[active]) {
        e.preventDefault()
        choose(filtered[active])
      }
    } else if (e.key === 'Escape') {
      close()
    }
  }

  const shown = filtered.slice(0, MAX_RENDERED)

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          className={`grv-control ${!required && value ? 'pr-16' : 'pr-10'}`}
          placeholder={placeholder}
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
            setOpen(true)
            if (value) onChange('')
          }}
          onKeyDown={onKeyDown}
        />
        {/* Native validation hook for "required" since the text box holds the label, not the value */}
        <input
          tabIndex={-1}
          aria-hidden="true"
          className="absolute inset-0 opacity-0 pointer-events-none"
          name={name}
          value={value}
          required={required}
          onChange={() => {}}
        />
        {!required && value && !disabled && (
          <button
            type="button"
            aria-label="Clear selection"
            className="absolute inset-y-0 right-8 px-1.5 flex items-center opacity-50 hover:opacity-100"
            onClick={() => {
              onChange('')
              setQuery('')
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Toggle ${name} list`}
          className="absolute inset-y-0 right-0 px-3 flex items-center opacity-60"
          disabled={disabled}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {open && !disabled && (
        <ul ref={listRef} id={listId} role="listbox" className="grv-combo__list">
          {shown.length === 0 ? (
            <li className="grv-combo__option opacity-60">No matches</li>
          ) : (
            shown.map((o, i) => (
              <li
                key={`${o.value}-${i}`}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={o.value === value}
                data-active={i === active}
                className="grv-combo__option"
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(o)
                }}
                onMouseEnter={() => setActive(i)}
              >
                {o.label}
              </li>
            ))
          )}
          {filtered.length > MAX_RENDERED && (
            <li className="grv-combo__option opacity-60">Type to narrow down more results…</li>
          )}
        </ul>
      )}
    </div>
  )
}
