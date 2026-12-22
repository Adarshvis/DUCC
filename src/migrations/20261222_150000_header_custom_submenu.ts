import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Header → Submenu Items: allow "Custom URL" children (no page). Idempotent.
// Manual copy: docs/manual-pgsql-migration-20261222_150000_header_custom_submenu.md

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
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
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    -- Custom URL items cannot be represented without a page; remove them before restoring NOT NULL
    DELETE FROM "header_nav_items_children" WHERE "page_id" IS NULL;
    ALTER TABLE "header_nav_items_children" ALTER COLUMN "page_id" SET NOT NULL;
  `)
}
