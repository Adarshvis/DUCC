import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Student Grievance Redressal: grievance-settings global, grievances + grievance-documents collections.
// Idempotent, so it is safe on databases restored from a dump. Manual copy: docs/manual-pgsql-migration-20261222_120000_add_grievance_redressal.md

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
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
  	"document_id" integer,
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
  	"buttons_submit_label" varchar DEFAULT 'Submit Grievance',
  	"buttons_reset_label" varchar DEFAULT 'Cancel / Reset',
  	"buttons_success_heading" varchar,
  	"buttons_success_message" varchar,
  	"notifications_send_applicant_confirmation" boolean DEFAULT true,
  	"notifications_confirmation_subject" varchar,
  	"notifications_send_status_update_email" boolean DEFAULT true,
  	"notifications_admin_alert_emails" varchar,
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
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  DO $$ BEGIN
    ALTER TABLE "grievances_status_history" ADD CONSTRAINT "grievances_status_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."grievances"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  
  DO $$ BEGIN
    ALTER TABLE "grievances" ADD CONSTRAINT "grievances_document_id_grievance_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."grievance_documents"("id") ON DELETE set null ON UPDATE no action;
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
  
  CREATE INDEX IF NOT EXISTS "grievances_document_idx" ON "grievances" USING btree ("document_id");
  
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
`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_grievances_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_grievance_documents_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_grievances_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_grievance_documents_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "grievances_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "grievance_documents_id";
  DROP TABLE IF EXISTS "grievance_settings" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_categories" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_category_groups" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_organization_units" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_colleges" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_grievance_priorities" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_grievance_levels" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_student_levels" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_member_types" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_fields" CASCADE;
  DROP TABLE IF EXISTS "grievance_settings_help_links" CASCADE;
  DROP TABLE IF EXISTS "grievance_documents" CASCADE;
  DROP TABLE IF EXISTS "grievances" CASCADE;
  DROP TABLE IF EXISTS "grievances_status_history" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_grievances_status_history_status";
  DROP TYPE IF EXISTS "public"."enum_grievances_status";
  DROP TYPE IF EXISTS "public"."enum_grievance_settings_fields_field_type";
  DROP TYPE IF EXISTS "public"."enum_grievance_settings_fields_visible_for";
  DROP TYPE IF EXISTS "public"."enum_grievance_settings_fields_width";
  DROP TYPE IF EXISTS "public"."enum_grievance_settings_member_types_kind";
`)
}
