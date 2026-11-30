-- Create "interview_sections" table
CREATE TABLE "public"."interview_sections" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "cycle_id" uuid NOT NULL,
  "role_id" uuid NOT NULL,
  "name" text NOT NULL,
  "display_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_interview_sections_cycle" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_interview_sections_role" FOREIGN KEY ("role_id") REFERENCES "public"."roles" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- Create index "idx_interview_sections_cycle_role" to table: "interview_sections"
CREATE INDEX "idx_interview_sections_cycle_role" ON "public"."interview_sections" ("cycle_id", "role_id");
-- Create "interview_questions" table
CREATE TABLE "public"."interview_questions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "cycle_id" uuid NOT NULL,
  "role_id" uuid NOT NULL,
  "section_id" uuid NULL,
  "question_text" text NOT NULL,
  "question_type" "public"."question_type" NOT NULL DEFAULT 'long_answer',
  "is_required" boolean NOT NULL DEFAULT true,
  "display_order" integer NOT NULL DEFAULT 0,
  "options" jsonb NULL,
  "description" text NULL,
  "score_min" integer NULL,
  "score_max" integer NULL,
  "ranked" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_interview_questions_cycle" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_interview_questions_role" FOREIGN KEY ("role_id") REFERENCES "public"."roles" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "fk_interview_questions_section" FOREIGN KEY ("section_id") REFERENCES "public"."interview_sections" ("id") ON UPDATE NO ACTION ON DELETE SET NULL,
  CONSTRAINT "interview_questions_score_scale_check" CHECK (
CASE
    WHEN (question_type = 'score'::public.question_type) THEN ((score_min IS NOT NULL) AND (score_max IS NOT NULL) AND (score_min < score_max))
    ELSE ((score_min IS NULL) AND (score_max IS NULL))
END)
);
-- Create index "idx_interview_questions_cycle_role" to table: "interview_questions"
CREATE INDEX "idx_interview_questions_cycle_role" ON "public"."interview_questions" ("cycle_id", "role_id");
-- Create index "idx_interview_questions_section" to table: "interview_questions"
CREATE INDEX "idx_interview_questions_section" ON "public"."interview_questions" ("section_id");
