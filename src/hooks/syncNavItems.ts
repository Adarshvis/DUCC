import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

/**
 * Keep submenu items that still make sense:
 * - "Custom URL" items: always kept (they have no page). An empty or invalid URL is
 *   reported by the field's own validation in the Header global, not silently dropped.
 * - "Page" items: keep only when the linked page still exists.
 */
export function filterNavChildren(
  children: any[] | null | undefined,
  validPageIds: Set<string>,
): any[] {
  if (!Array.isArray(children)) return []
  return children.filter((child) => {
    if (child?.type === 'custom') return true
    const pageRef = child?.page
    if (pageRef && typeof pageRef === 'object' && 'id' in pageRef) {
      return validPageIds.has(String(pageRef.id))
    }
    if (typeof pageRef === 'number' || typeof pageRef === 'string') {
      return validPageIds.has(String(pageRef))
    }
    return false
  })
}

async function syncNavToHeader(payload: any) {
  // 1. Fetch current header to preserve manual items and submenus
  const header = await payload.findGlobal({ slug: 'header', depth: 0 })
  const existingNav = header.navItems || []
  const hiddenPageUrls = new Set(
    (header.navSyncHiddenPageUrls || [])
      .map((item: { url?: string }) => item?.url)
      .filter((url: unknown): url is string => typeof url === 'string' && url.length > 0),
  )
  const lastSyncedPageUrls = new Set(
    (header.navSyncLastSyncedPageUrls || [])
      .map((item: { url?: string }) => item?.url)
      .filter((url: unknown): url is string => typeof url === 'string' && url.length > 0),
  )

  // 2. Fetch all pages so we can distinguish between page links and manual external links
  const allPages = await payload.find({ collection: 'pages', limit: 1000, depth: 0 })
  const allPageIds = new Set<string>(allPages.docs.map((p: any) => String(p.id)))
  const allPageUrls = new Set(allPages.docs.map((p: any) => p.slug === 'home' ? '/' : `/${p.slug}`))

  // 3. Filter out existing nav items that belong to pages (we will rebuild them). 
  // This leaves behind completely manual/external links so they don't get deleted!
  const manualNavItems = existingNav.filter((item: any) => !allPageUrls.has(item.url))

  const sanitizeChildren = (children: any[] | null | undefined) =>
    filterNavChildren(children, allPageIds)

  // 4. Fetch the pages that SHOULD be in the nav
  const activePages = await payload.find({
    collection: 'pages',
    where: { showInNav: { equals: true }, status: { equals: 'published' } },
    sort: ['navOrder', 'createdAt'],
    limit: 1000,
    depth: 0
  })
  const activePageUrls = new Set(
    activePages.docs.map((page: any) => (page.slug === 'home' ? '/' : `/${page.slug}`)),
  )

  // Detect page links removed manually from Header nav after previous sync and persist them as hidden.
  const currentPageUrlsInNav = new Set(
    existingNav
      .map((item: any) => item?.url)
      .filter((url: unknown): url is string => typeof url === 'string' && activePageUrls.has(url)),
  )

  for (const url of lastSyncedPageUrls) {
    if (activePageUrls.has(url) && !currentPageUrlsInNav.has(url)) {
      hiddenPageUrls.add(url)
    }
  }

  // If admin adds a previously hidden page URL back manually, unhide it.
  for (const url of currentPageUrlsInNav) {
    hiddenPageUrls.delete(url)
  }

  // If a page is newly eligible for sync, do not keep stale hidden state.
  for (const url of activePageUrls) {
    if (!lastSyncedPageUrls.has(url)) {
      hiddenPageUrls.delete(url)
    }
  }

  // Keep hidden list clean by retaining only currently active page URLs.
  const nextHiddenUrls = [...hiddenPageUrls].filter((url) => activePageUrls.has(url))
  const nextHiddenSet = new Set(nextHiddenUrls)

  // 5. Build the new page links, but PRESERVE their existing `children` submenus
  const pageNavItems = activePages.docs.map((page: any) => {
    const url = page.slug === 'home' ? '/' : `/${page.slug}`
    const previousItem = existingNav.find((item: any) => item.url === url)
    return {
      label: page.title,
      url: url,
      children: sanitizeChildren(previousItem?.children), // Keep valid submenus only.
    }
  }).filter((item: any) => !nextHiddenSet.has(item.url))

  // Combine them: Page links first (sorted by navOrder), then any manual links at the end
  const navItems = [...pageNavItems, ...manualNavItems]

  await payload.updateGlobal({
    slug: 'header',
    data: {
      navItems,
      navSyncHiddenPageUrls: nextHiddenUrls.map((url) => ({ url })),
      navSyncLastSyncedPageUrls: pageNavItems.map((item: any) => ({ url: item.url })),
    },
    overrideAccess: true,
  })
}

export const syncNavAfterChange: CollectionAfterChangeHook = async ({ req }) => {
  // Run in background — don't block the save
  syncNavToHeader(req.payload).catch((err) => {
    req.payload.logger.error(`Failed to sync nav after change: ${err}`)
  })
}

export const syncNavAfterDelete: CollectionAfterDeleteHook = async ({ req }) => {
  // Run in background — don't block the save
  syncNavToHeader(req.payload).catch((err) => {
    req.payload.logger.error(`Failed to sync nav after delete: ${err}`)
  })
}
