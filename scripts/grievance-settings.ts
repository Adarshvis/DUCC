import 'dotenv/config'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { seedGrievanceSettings } from '../src/grievance/server'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULTS_FILE = path.join(root, 'src', 'grievance', 'defaults.json')

/** Keys that belong to one database, not to the shared settings. */
const DROP_KEYS = new Set(['id', 'createdAt', 'updatedAt', 'globalType', 'seeded', '_status'])
const DROP_NOTIFICATION_KEYS = new Set(['recipients', 'recipientsInitialized'])

function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (DROP_KEYS.has(k) || v === null || v === undefined) continue
      out[k] = clean(v)
    }
    return out
  }
  return value
}

function summary(doc: Record<string, unknown>): string {
  const count = (k: string) => (Array.isArray(doc[k]) ? (doc[k] as unknown[]).length : 0)
  return [
    `fields ${count('fields')}`,
    `member types ${count('memberTypes')}`,
    `colleges ${count('colleges')}`,
    `organization units ${count('organizationUnits')}`,
    `category groups ${count('categoryGroups')}`,
    `categories ${count('categories')}`,
  ].join(', ')
}

async function main() {
  const [command, ...flags] = process.argv.slice(2)
  if (command !== 'export' && command !== 'seed') {
    console.error('Usage: grievance-settings.ts export | seed [--force]')
    process.exit(1)
  }

  // Skip onInit: it would auto-seed before this command could report what it did.
  const payload = await getPayload({ config, disableOnInit: true })

  if (command === 'export') {
    const doc = (await payload.findGlobal({ slug: 'grievance-settings', depth: 0 })) as unknown as Record<
      string,
      unknown
    >
    if (!Array.isArray(doc.fields) || doc.fields.length === 0) {
      console.error('The Grievance Form Settings in this database are empty: nothing to export.')
      process.exit(1)
    }
    const data = clean(doc) as Record<string, unknown>
    const notifications = { ...((data.notifications as Record<string, unknown>) || {}) }
    for (const k of DROP_NOTIFICATION_KEYS) delete notifications[k]
    data.notifications = notifications

    fs.writeFileSync(DEFAULTS_FILE, JSON.stringify(data, null, 2) + '\n')
    console.log(`Exported to ${path.relative(root, DEFAULTS_FILE)} (${summary(data)}).`)
    console.log('Commit that file; other machines run `pnpm grievance:seed --force` to load it.')
  } else {
    const force = flags.includes('--force')
    const { doc, seeded } = await seedGrievanceSettings(payload, { force })
    console.log(
      seeded
        ? `Loaded src/grievance/defaults.json into the database (${summary(doc)}).`
        : `Settings already present (${summary(doc)}): nothing to do. Use --force to overwrite them.`,
    )
  }
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
