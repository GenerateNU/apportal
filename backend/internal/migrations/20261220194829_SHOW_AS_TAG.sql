-- Modify "questions" table
ALTER TABLE "public"."questions" ADD COLUMN "show_as_tag" boolean NOT NULL DEFAULT false;
