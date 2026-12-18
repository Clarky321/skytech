CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "revision_search_gin" ON "content_revisions" USING gin (to_tsvector('russian'::regconfig,"title" || ' ' || "excerpt" || ' ' || "plain_text"));--> statement-breakpoint
CREATE INDEX "revision_literal_trgm" ON "content_revisions" USING gin (lower("title" || ' ' || "excerpt" || ' ' || "plain_text") gin_trgm_ops);
