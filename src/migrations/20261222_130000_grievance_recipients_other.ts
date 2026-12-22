import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Grievance recipients list (replaces the comma-separated alert emails) and "Other → please specify" labels.
// Idempotent. Manual copy: docs/manual-pgsql-migration-20261222_130000_grievance_recipients_other.md

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "grievance_settings_notifications_recipients" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "email" varchar NOT NULL,
      "name" varchar,
      "active" boolean DEFAULT true
    );
    
    DO $$ BEGIN
      ALTER TABLE "grievance_settings_notifications_recipients" ADD CONSTRAINT "grievance_settings_notifications_recipients_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
    
    CREATE INDEX IF NOT EXISTS "grievance_settings_notifications_recipients_order_idx" ON "grievance_settings_notifications_recipients" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "grievance_settings_notifications_recipients_parent_id_idx" ON "grievance_settings_notifications_recipients" USING btree ("_parent_id");
    
    ALTER TABLE "grievance_settings" ADD COLUMN IF NOT EXISTS "notifications_recipients_initialized" boolean DEFAULT false;
    ALTER TABLE "grievance_settings" ADD COLUMN IF NOT EXISTS "ui_other_specify_label" varchar;
    ALTER TABLE "grievance_settings" ADD COLUMN IF NOT EXISTS "ui_other_specify_placeholder" varchar;
    ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "notifications_admin_alert_emails";
    
    -- Fill the new labels on an already-seeded settings row
    UPDATE "grievance_settings" SET "ui_other_specify_label" = 'Please specify' WHERE "ui_other_specify_label" IS NULL;
    UPDATE "grievance_settings" SET "ui_other_specify_placeholder" = 'Enter the details for "Other"' WHERE "ui_other_specify_placeholder" IS NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    DROP TABLE IF EXISTS "grievance_settings_notifications_recipients" CASCADE;
    ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "notifications_recipients_initialized";
    ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "ui_other_specify_label";
    ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "ui_other_specify_placeholder";
    ALTER TABLE "grievance_settings" ADD COLUMN IF NOT EXISTS "notifications_admin_alert_emails" varchar;
  `)
}
