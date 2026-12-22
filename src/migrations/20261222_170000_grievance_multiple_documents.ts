import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Grievances: several supporting documents per grievance (grievances_rels) + Max Files setting. Idempotent.
// Manual copy: docs/manual-pgsql-migration-20261222_170000_grievance_multiple_documents.md

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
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
    
    -- Move existing single-document links into the new list, then drop the old column
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'grievances' AND column_name = 'document_id') THEN
        INSERT INTO "grievances_rels" ("order", "parent_id", "path", "grievance_documents_id")
          SELECT 1, "id", 'documents', "document_id" FROM "grievances" WHERE "document_id" IS NOT NULL;
        ALTER TABLE "grievances" DROP COLUMN "document_id";
      END IF;
    END $$;
    
    -- Grievance Form Settings → OTP & Attachments → Max Files
    ALTER TABLE "grievance_settings" ADD COLUMN IF NOT EXISTS "attachments_max_files" numeric DEFAULT 1;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "grievances" ADD COLUMN IF NOT EXISTS "document_id" integer;
    UPDATE "grievances" g SET "document_id" = r."grievance_documents_id"
      FROM (SELECT DISTINCT ON ("parent_id") "parent_id", "grievance_documents_id" FROM "grievances_rels" WHERE "path" = 'documents' ORDER BY "parent_id", "order") r
      WHERE r."parent_id" = g."id";
    DO $$ BEGIN
      ALTER TABLE "grievances" ADD CONSTRAINT "grievances_document_id_grievance_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."grievance_documents"("id") ON DELETE set null ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
    CREATE INDEX IF NOT EXISTS "grievances_document_idx" ON "grievances" USING btree ("document_id");
    DROP TABLE IF EXISTS "grievances_rels" CASCADE;
    ALTER TABLE "grievance_settings" DROP COLUMN IF EXISTS "attachments_max_files";
  `)
}
