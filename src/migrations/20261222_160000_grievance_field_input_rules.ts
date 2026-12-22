import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Grievance form: per-field "Allowed input" type + min/max characters. Idempotent.
// Manual copy: docs/manual-pgsql-migration-20261222_160000_grievance_field_input_rules.md

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_grievance_settings_fields_input_format" AS ENUM('any', 'plain_text', 'person_name', 'id_code', 'digits', 'mobile', 'email');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
    
    ALTER TABLE "grievance_settings_fields" ADD COLUMN IF NOT EXISTS "input_format" "enum_grievance_settings_fields_input_format";
    ALTER TABLE "grievance_settings_fields" ADD COLUMN IF NOT EXISTS "min_length" numeric;
    ALTER TABLE "grievance_settings_fields" ADD COLUMN IF NOT EXISTS "max_length" numeric;
    
    -- Default rules for the built-in fields (only where an admin has not chosen one yet)
    UPDATE "grievance_settings_fields" SET "input_format" = 'id_code', "min_length" = 3, "max_length" = 30 WHERE "key" = 'memberId' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'id_code', "min_length" = 3, "max_length" = 30 WHERE "key" = 'rollNo' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'person_name', "min_length" = 2, "max_length" = 100 WHERE "key" = 'applicantName' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'mobile', "min_length" = NULL, "max_length" = 10 WHERE "key" = 'contactNo' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'email', "min_length" = NULL, "max_length" = 254 WHERE "key" = 'email' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'any', "min_length" = NULL, "max_length" = 500 WHERE "key" = 'address' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'plain_text', "min_length" = 2, "max_length" = 150 WHERE "key" = 'programme' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'any', "min_length" = 10, "max_length" = 3000 WHERE "key" = 'description' AND "input_format" IS NULL;
    UPDATE "grievance_settings_fields" SET "input_format" = 'any', "min_length" = NULL, "max_length" = 3000 WHERE "key" = 'solution' AND "input_format" IS NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "grievance_settings_fields" DROP COLUMN IF EXISTS "input_format";
    ALTER TABLE "grievance_settings_fields" DROP COLUMN IF EXISTS "min_length";
    ALTER TABLE "grievance_settings_fields" DROP COLUMN IF EXISTS "max_length";
    DROP TYPE IF EXISTS "public"."enum_grievance_settings_fields_input_format";
  `)
}
