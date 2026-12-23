-- ============================================================================
-- GRIEVANCE REDRESSAL + HEADER CUSTOM SUBMENU: database changes
--
-- Same final schema as these five migrations in src/migrations:
--   20261222_120000, 20261222_130000, 20261222_150000, 20261222_160000, 20261222_170000
--
-- * Adds 16 new tables, plus 2 nullable columns on payload_locked_documents_rels.
-- * Changes header_nav_items_children: page_id becomes optional, and type /
--   custom_label / custom_url get the types Payload expects. Rows are kept.
-- * Deletes no tables, columns or rows.
-- * Runs in one transaction: any error undoes everything. Safe to run twice.
--
-- 1. Take a backup:   pg_dump -Fc -d "<DATABASE_URL>" -f before-grievance.dump
-- 2. Run this file:   psql -X -v ON_ERROR_STOP=1 -d "<DATABASE_URL>" -f GRIEVANCE-MIGRATION.sql
--    (or open it in the pgAdmin Query Tool on the right database and execute it all)
-- 3. Then deploy / restart the new code.
--
-- Default form fields and dropdown options are not inserted here. The app writes
-- them itself on the first visit to /grievance-redressal.
-- ============================================================================

BEGIN;

-- Give up instead of blocking the live site if a table is busy
SET LOCAL lock_timeout = '10s';
SET LOCAL search_path = public;

-- ---------------------------------------------------------------------------
-- 0. Safety checks
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  app_owner name;
BEGIN
  IF to_regclass('public.payload_locked_documents_rels') IS NULL
     OR to_regclass('public.header_nav_items_children') IS NULL THEN
    RAISE EXCEPTION 'This is not the DUCC database (Payload tables not found). Nothing was changed.';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public'
               AND ((table_name = 'grievances' AND column_name = 'document_id')
                 OR (table_name = 'grievance_settings' AND column_name = 'notifications_admin_alert_emails'))) THEN
    RAISE EXCEPTION 'Some of the grievance migrations were already run here. Run the remaining docs/manual-pgsql-migration-20261222_* scripts instead. Nothing was changed.';
  END IF;

  -- Create the new tables as the owner of the existing ones, so the app can use them
  -- even if this script is run by another admin user.
  SELECT tableowner INTO app_owner FROM pg_tables
    WHERE schemaname = 'public' AND tablename = 'payload_locked_documents_rels';
  EXECUTE format('SET LOCAL ROLE %I', app_owner);
END $$;

-- ---------------------------------------------------------------------------
-- 1. Grievance types, tables, foreign keys and indexes
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE "public"."enum_grievance_settings_fields_input_format" AS ENUM('any', 'plain_text', 'person_name', 'id_code', 'digits', 'mobile', 'email');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."enum_grievances_status_history_status" AS ENUM('submitted', 'under_review', 'forwarded', 'in_progress', 'resolved', 'rejected', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."enum_grievances_status" AS ENUM('submitted', 'under_review', 'forwarded', 'in_progress', 'resolved', 'rejected', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."enum_grievance_settings_fields_field_type" AS ENUM('text', 'tel', 'email', 'textarea', 'select', 'searchable-select', 'file');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."enum_grievance_settings_fields_visible_for" AS ENUM('all', 'student_only', 'non_student', 'employee_and_student', 'when_upload_yes');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."enum_grievance_settings_fields_width" AS ENUM('half', 'full');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."enum_grievance_settings_member_types_kind" AS ENUM('student', 'employee', 'guest');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "grievances_status_history" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "status" "enum_grievances_status_history_status",
  "changed_at" timestamp(3) with time zone,
  "changed_by" varchar,
  "remarks" varchar
);

CREATE TABLE IF NOT EXISTS "grievances" (
  "id" serial PRIMARY KEY NOT NULL,
  "reference_number" varchar NOT NULL,
  "status" "enum_grievances_status" DEFAULT 'submitted' NOT NULL,
  "remarks" varchar,
  "email_verified" boolean,
  "member_type_label" varchar,
  "member_type" varchar,
  "applicant_name" varchar NOT NULL,
  "email" varchar NOT NULL,
  "contact_no" varchar,
  "member_id" varchar,
  "roll_no" varchar,
  "address" varchar,
  "programme" varchar,
  "college" varchar,
  "student_level" varchar,
  "organization_unit" varchar,
  "organization_unit_code" varchar,
  "category_group_label" varchar,
  "category_label" varchar,
  "category" varchar,
  "grievance_level" varchar,
  "grievance_priority" varchar,
  "description" varchar NOT NULL,
  "solution" varchar,
  "custom_data" jsonb,
  "declaration_accepted" boolean,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "grievance_documents" (
  "id" serial PRIMARY KEY NOT NULL,
  "reference_number" varchar,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "url" varchar,
  "thumbnail_u_r_l" varchar,
  "filename" varchar,
  "mime_type" varchar,
  "filesize" numeric,
  "width" numeric,
  "height" numeric,
  "focal_x" numeric,
  "focal_y" numeric
);

ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "grievances_id" integer;
ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "grievance_documents_id" integer;

CREATE TABLE IF NOT EXISTS "grievance_settings_help_links" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "label" varchar NOT NULL,
  "url" varchar NOT NULL,
  "new_tab" boolean DEFAULT true,
  "note" varchar
);

CREATE TABLE IF NOT EXISTS "grievance_settings_fields" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "key" varchar NOT NULL,
  "label" varchar NOT NULL,
  "field_type" "enum_grievance_settings_fields_field_type" DEFAULT 'text' NOT NULL,
  "visible_for" "enum_grievance_settings_fields_visible_for" DEFAULT 'all' NOT NULL,
  "width" "enum_grievance_settings_fields_width" DEFAULT 'half',
  "enabled" boolean DEFAULT true,
  "required" boolean DEFAULT false,
  "placeholder" varchar,
  "help_text" varchar,
  "max_words" numeric,
  "input_format" "enum_grievance_settings_fields_input_format",
  "min_length" numeric,
  "max_length" numeric,
  "options" varchar
);

CREATE TABLE IF NOT EXISTS "grievance_settings_member_types" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "kind" "enum_grievance_settings_member_types_kind" DEFAULT 'student' NOT NULL,
  "enabled" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS "grievance_settings_student_levels" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "enabled" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS "grievance_settings_grievance_levels" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "enabled" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS "grievance_settings_grievance_priorities" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "enabled" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS "grievance_settings_colleges" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "enabled" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS "grievance_settings_organization_units" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "code" varchar NOT NULL,
  "label" varchar NOT NULL,
  "student_levels" varchar,
  "enabled" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS "grievance_settings_category_groups" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "enabled" boolean DEFAULT true,
  "member_types" varchar
);

CREATE TABLE IF NOT EXISTS "grievance_settings_categories" (
  "_order" integer NOT NULL,
  "_parent_id" integer NOT NULL,
  "id" varchar PRIMARY KEY NOT NULL,
  "value" varchar NOT NULL,
  "label" varchar NOT NULL,
  "enabled" boolean DEFAULT true,
  "group_value" varchar,
  "member_types" varchar
);

CREATE TABLE IF NOT EXISTS "grievance_settings" (
  "id" serial PRIMARY KEY NOT NULL,
  "seeded" boolean DEFAULT false,
  "kicker" varchar,
  "page_heading" varchar,
  "intro" varchar,
  "section_heading" varchar,
  "info_banner" varchar,
  "declaration_text" varchar,
  "require_declaration" boolean DEFAULT true,
  "show_tracker_tab" boolean DEFAULT true,
  "tracker_heading" varchar,
  "tracker_intro" varchar,
  "reference_prefix" varchar DEFAULT 'DU-GRV',
  "otp_enabled" boolean DEFAULT true,
  "otp_expiry_minutes" numeric DEFAULT 10,
  "otp_resend_cooldown_seconds" numeric DEFAULT 60,
  "otp_send_button_label" varchar DEFAULT 'Get OTP',
  "otp_verify_button_label" varchar DEFAULT 'Verify OTP',
  "otp_otp_field_label" varchar DEFAULT 'Enter Email OTP',
  "otp_verified_message" varchar,
  "otp_email_subject" varchar,
  "otp_email_intro" varchar,
  "attachments_max_size_m_b" numeric DEFAULT 10,
  "attachments_allowed_extensions" varchar DEFAULT 'jpg,jpeg,pdf,png',
  "attachments_max_files" numeric DEFAULT 1,
  "buttons_submit_label" varchar DEFAULT 'Submit Grievance',
  "buttons_reset_label" varchar DEFAULT 'Cancel / Reset',
  "buttons_success_heading" varchar,
  "buttons_success_message" varchar,
  "notifications_send_applicant_confirmation" boolean DEFAULT true,
  "notifications_confirmation_subject" varchar,
  "notifications_send_status_update_email" boolean DEFAULT true,
  "notifications_recipients_initialized" boolean DEFAULT false,
  "notifications_admin_alert_subject" varchar,
  "ui_select_placeholder" varchar,
  "ui_change_email_label" varchar,
  "ui_otp_placeholder" varchar,
  "ui_sending_label" varchar,
  "ui_verifying_label" varchar,
  "ui_verify_reminder_prefix" varchar,
  "ui_verify_reminder_suffix" varchar,
  "ui_dev_otp_note" varchar,
  "ui_has_upload_yes_label" varchar,
  "ui_has_upload_no_label" varchar,
  "ui_remove_file_label" varchar,
  "ui_ref_number_label" varchar,
  "ui_copy_ref_label" varchar,
  "ui_copied_ref_label" varchar,
  "ui_track_btn_label" varchar,
  "ui_submit_another_label" varchar,
  "ui_track_ref_label" varchar,
  "ui_track_ref_placeholder" varchar,
  "ui_track_email_label" varchar,
  "ui_track_email_placeholder" varchar,
  "ui_check_status_label" varchar,
  "ui_checking_label" varchar,
  "ui_remarks_heading" varchar,
  "ui_sidebar_heading" varchar,
  "ui_sidebar_subtitle" varchar,
  "ui_other_specify_label" varchar,
  "ui_other_specify_placeholder" varchar,
  "updated_at" timestamp(3) with time zone,
  "created_at" timestamp(3) with time zone
);

DO $$ BEGIN
  ALTER TABLE "grievances_status_history" ADD CONSTRAINT "grievances_status_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievances"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_grievances_fk" FOREIGN KEY ("grievances_id") REFERENCES "public"."grievances"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_grievance_documents_fk" FOREIGN KEY ("grievance_documents_id") REFERENCES "public"."grievance_documents"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_help_links" ADD CONSTRAINT "grievance_settings_help_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_fields" ADD CONSTRAINT "grievance_settings_fields_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_member_types" ADD CONSTRAINT "grievance_settings_member_types_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_student_levels" ADD CONSTRAINT "grievance_settings_student_levels_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_grievance_levels" ADD CONSTRAINT "grievance_settings_grievance_levels_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_grievance_priorities" ADD CONSTRAINT "grievance_settings_grievance_priorities_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_colleges" ADD CONSTRAINT "grievance_settings_colleges_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_organization_units" ADD CONSTRAINT "grievance_settings_organization_units_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_category_groups" ADD CONSTRAINT "grievance_settings_category_groups_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievance_settings_categories" ADD CONSTRAINT "grievance_settings_categories_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievance_settings"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS "grievances_status_history_order_idx" ON "grievances_status_history" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievances_status_history_parent_id_idx" ON "grievances_status_history" USING btree ("_parent_id");
CREATE UNIQUE INDEX IF NOT EXISTS "grievances_reference_number_idx" ON "grievances" USING btree ("reference_number");
CREATE INDEX IF NOT EXISTS "grievances_email_idx" ON "grievances" USING btree ("email");
CREATE INDEX IF NOT EXISTS "grievances_updated_at_idx" ON "grievances" USING btree ("updated_at");
CREATE INDEX IF NOT EXISTS "grievances_created_at_idx" ON "grievances" USING btree ("created_at");
CREATE INDEX IF NOT EXISTS "grievance_documents_updated_at_idx" ON "grievance_documents" USING btree ("updated_at");
CREATE INDEX IF NOT EXISTS "grievance_documents_created_at_idx" ON "grievance_documents" USING btree ("created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "grievance_documents_filename_idx" ON "grievance_documents" USING btree ("filename");
CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_grievances_id_idx" ON "payload_locked_documents_rels" USING btree ("grievances_id");
CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_grievance_documents_id_idx" ON "payload_locked_documents_rels" USING btree ("grievance_documents_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_help_links_order_idx" ON "grievance_settings_help_links" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_help_links_parent_id_idx" ON "grievance_settings_help_links" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_fields_order_idx" ON "grievance_settings_fields" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_fields_parent_id_idx" ON "grievance_settings_fields" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_member_types_order_idx" ON "grievance_settings_member_types" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_member_types_parent_id_idx" ON "grievance_settings_member_types" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_student_levels_order_idx" ON "grievance_settings_student_levels" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_student_levels_parent_id_idx" ON "grievance_settings_student_levels" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_grievance_levels_order_idx" ON "grievance_settings_grievance_levels" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_grievance_levels_parent_id_idx" ON "grievance_settings_grievance_levels" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_grievance_priorities_order_idx" ON "grievance_settings_grievance_priorities" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_grievance_priorities_parent_id_idx" ON "grievance_settings_grievance_priorities" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_colleges_order_idx" ON "grievance_settings_colleges" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_colleges_parent_id_idx" ON "grievance_settings_colleges" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_organization_units_order_idx" ON "grievance_settings_organization_units" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_organization_units_parent_id_idx" ON "grievance_settings_organization_units" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_category_groups_order_idx" ON "grievance_settings_category_groups" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_category_groups_parent_id_idx" ON "grievance_settings_category_groups" USING btree ("_parent_id");
CREATE INDEX IF NOT EXISTS "grievance_settings_categories_order_idx" ON "grievance_settings_categories" USING btree ("_order");
CREATE INDEX IF NOT EXISTS "grievance_settings_categories_parent_id_idx" ON "grievance_settings_categories" USING btree ("_parent_id");

-- ---------------------------------------------------------------------------
-- 2. Notification recipients
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 3. Documents attached to a grievance (several per grievance)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "grievances_rels" (
  "id" serial PRIMARY KEY NOT NULL,
  "order" integer,
  "parent_id" integer NOT NULL,
  "path" varchar NOT NULL,
  "grievance_documents_id" integer
);

DO $$ BEGIN
  ALTER TABLE "grievances_rels" ADD CONSTRAINT "grievances_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."grievances"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "grievances_rels" ADD CONSTRAINT "grievances_rels_grievance_documents_fk" FOREIGN KEY ("grievance_documents_id") REFERENCES "public"."grievance_documents"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "grievances_rels_order_idx" ON "grievances_rels" USING btree ("order");
CREATE INDEX IF NOT EXISTS "grievances_rels_parent_idx" ON "grievances_rels" USING btree ("parent_id");
CREATE INDEX IF NOT EXISTS "grievances_rels_path_idx" ON "grievances_rels" USING btree ("path");
CREATE INDEX IF NOT EXISTS "grievances_rels_grievance_documents_id_idx" ON "grievances_rels" USING btree ("grievance_documents_id");

-- ---------------------------------------------------------------------------
-- 4. Header submenu: allow "Custom URL" items
-- ---------------------------------------------------------------------------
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
      WHERE table_schema = 'public' AND table_name = 'header_nav_items_children' AND column_name = 'type') <> 'enum_header_nav_items_children_type' THEN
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

-- ---------------------------------------------------------------------------
-- Check: every row should say true
-- ---------------------------------------------------------------------------
SELECT t AS item, to_regclass('public.' || t) IS NOT NULL AS ok
FROM unnest(ARRAY[
  'grievances_status_history',
  'grievances',
  'grievance_documents',
  'grievance_settings_help_links',
  'grievance_settings_fields',
  'grievance_settings_member_types',
  'grievance_settings_student_levels',
  'grievance_settings_grievance_levels',
  'grievance_settings_grievance_priorities',
  'grievance_settings_colleges',
  'grievance_settings_organization_units',
  'grievance_settings_category_groups',
  'grievance_settings_categories',
  'grievance_settings',
  'grievance_settings_notifications_recipients',
  'grievances_rels'
]) AS t
UNION ALL
SELECT 'payload_locked_documents_rels columns', count(*) = 2
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'payload_locked_documents_rels'
  AND column_name IN ('grievances_id', 'grievance_documents_id')
UNION ALL
SELECT 'header submenu type column', count(*) = 1
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'header_nav_items_children'
  AND column_name = 'type' AND udt_name = 'enum_header_nav_items_children_type';
