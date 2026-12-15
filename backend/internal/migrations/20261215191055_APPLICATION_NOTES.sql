-- Create "application_notes" table
CREATE TABLE "public"."application_notes" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "application_id" uuid NOT NULL,
  "author_nuid" text NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_application_notes_application" FOREIGN KEY ("application_id") REFERENCES "public"."applications" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_application_notes_author" FOREIGN KEY ("author_nuid") REFERENCES "public"."users" ("nuid") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "application_notes_body_len" CHECK ((char_length(body) >= 1) AND (char_length(body) <= 500))
);
-- Create index "idx_application_notes_app" to table: "application_notes"
CREATE INDEX "idx_application_notes_app" ON "public"."application_notes" ("application_id");
