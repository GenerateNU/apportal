-- Create "written_answer_versions" table
CREATE TABLE "public"."written_answer_versions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "application_id" uuid NOT NULL,
  "question_id" uuid NOT NULL,
  "answer_text" text NULL,
  "answer_options" jsonb NULL,
  "answer_file_path" text NULL,
  "answer_file_name" text NULL,
  "edited_by_nuid" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_written_answer_versions_application" FOREIGN KEY ("application_id") REFERENCES "public"."applications" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_written_answer_versions_edited_by" FOREIGN KEY ("edited_by_nuid") REFERENCES "public"."users" ("nuid") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "fk_written_answer_versions_question" FOREIGN KEY ("question_id") REFERENCES "public"."questions" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Create index "idx_written_answer_versions_app_question" to table: "written_answer_versions"
CREATE INDEX "idx_written_answer_versions_app_question" ON "public"."written_answer_versions" ("application_id", "question_id", "created_at");
INSERT INTO "public"."written_answer_versions" ("application_id", "question_id", "answer_text", "answer_options", "answer_file_path", "answer_file_name", "edited_by_nuid", "created_at")
SELECT wa."application_id", wa."question_id", wa."answer_text", wa."answer_options", wa."answer_file_path", wa."answer_file_name", a."user_nuid", wa."submitted_at"
FROM "public"."written_answers" wa
JOIN "public"."applications" a ON a."id" = wa."application_id"
WHERE a."stage" <> 'draft';
