ALTER TABLE "content" ADD COLUMN "source_key" text;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "library" jsonb;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "import_hash" text;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "imported_revision_id" uuid;--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "content_sourceKey_unique" UNIQUE("source_key");--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "library_private" CHECK ("content"."source_key" is null or ("content"."library" is not null and "content"."published_revision_id" is null and "content"."status" not in ('published','scheduled')));