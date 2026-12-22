# Manual PostgreSQL Migration Script (20261222_130000_grievance_recipients_other)

Run **after** `docs/manual-pgsql-migration-20261222_120000_add_grievance_redressal.md`.
Use this when `pnpm migrate` cannot run on the server.

- Adds the **Grievance Recipients** list (Grievance Form Settings → Notifications) and removes the old
  comma-separated alert-emails column.
- Adds the labels for the "Please specify" box shown when an "Other" option is chosen.
- On the next visit to `/grievance-redressal` the recipients list is filled with the email of every
  Super Admin user; admins can then add or remove addresses in the panel.
- Idempotent; take a backup first.

## SQL (UP)

```sql
BEGIN;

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

COMMIT;
```

## SQL (DOWN)

```sql
BEGIN;

DROP TABLE IF EXISTS "grievance_settings_notifications_recipients" CASCADE;
ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "notifications_recipients_initialized";
ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "ui_other_specify_label";
ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "ui_other_specify_placeholder";
ALTER TABLE "grievance_settings" ADD COLUMN IF NOT EXISTS "notifications_admin_alert_emails" varchar;

COMMIT;
```
