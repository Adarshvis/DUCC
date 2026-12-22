# Manual PostgreSQL Migration Script (20261222_150000_header_custom_submenu)

Use this when `pnpm migrate` cannot run on the server.

Fixes **Header → Navigation Items → Submenu Items → Custom URL**: such items have no page, but
`header_nav_items_children.page_id` was `NOT NULL`, so they could not be saved. It also creates the
`type` enum Payload expects and converts hand-added `text` columns.

- Idempotent; safe to run more than once. Take a backup first.
- DOWN deletes all Custom URL submenu items (they cannot exist once `page_id` is `NOT NULL` again).

## SQL (UP)

```sql
BEGIN;

-- Enum Payload expects for the submenu "type" select
DO $$ BEGIN
  CREATE TYPE "public"."enum_header_nav_items_children_type" AS ENUM('page', 'custom');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Custom URL items have no page
ALTER TABLE "header_nav_items_children" ALTER COLUMN "page_id" DROP NOT NULL;

-- Columns (may be missing on databases where they were never added by hand)
ALTER TABLE "header_nav_items_children" ADD COLUMN IF NOT EXISTS "type" "enum_header_nav_items_children_type" DEFAULT 'page';
ALTER TABLE "header_nav_items_children" ADD COLUMN IF NOT EXISTS "custom_label" varchar;
ALTER TABLE "header_nav_items_children" ADD COLUMN IF NOT EXISTS "custom_url" varchar;

-- Convert hand-added text columns to the types Payload uses
DO $$ BEGIN
  IF (SELECT udt_name FROM information_schema.columns
      WHERE table_name = 'header_nav_items_children' AND column_name = 'type') <> 'enum_header_nav_items_children_type' THEN
    ALTER TABLE "header_nav_items_children" ALTER COLUMN "type" DROP DEFAULT;
    ALTER TABLE "header_nav_items_children" ALTER COLUMN "type" TYPE "enum_header_nav_items_children_type"
      USING (CASE WHEN "type" IN ('page', 'custom') THEN "type" ELSE 'page' END)::"enum_header_nav_items_children_type";
  END IF;
END $$;
ALTER TABLE "header_nav_items_children" ALTER COLUMN "type" SET DEFAULT 'page';
ALTER TABLE "header_nav_items_children" ALTER COLUMN "custom_label" TYPE varchar;
ALTER TABLE "header_nav_items_children" ALTER COLUMN "custom_url" TYPE varchar;

UPDATE "header_nav_items_children" SET "type" = 'page' WHERE "type" IS NULL;

COMMIT;
```

## SQL (DOWN)

```sql
BEGIN;

-- Custom URL items cannot be represented without a page; remove them before restoring NOT NULL
DELETE FROM "header_nav_items_children" WHERE "page_id" IS NULL;
ALTER TABLE "header_nav_items_children" ALTER COLUMN "page_id" SET NOT NULL;

COMMIT;
```
