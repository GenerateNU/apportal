-- Create "interview_answers" table
CREATE TABLE "public"."interview_answers" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "interview_id" uuid NOT NULL,
  "question_id" uuid NOT NULL,
  "answer_text" text NULL,
  "answer_options" jsonb NULL,
  "score" integer NULL,
  "answered_by" text NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_interview_answers_answerer" FOREIGN KEY ("answered_by") REFERENCES "public"."users" ("nuid") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "fk_interview_answers_interview" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_interview_answers_question" FOREIGN KEY ("question_id") REFERENCES "public"."interview_questions" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "idx_interview_answers_question" to table: "interview_answers"
CREATE INDEX "idx_interview_answers_question" ON "public"."interview_answers" ("question_id");
-- Create index "interview_answers_interview_id_question_id_key" to table: "interview_answers"
CREATE UNIQUE INDEX "interview_answers_interview_id_question_id_key" ON "public"."interview_answers" ("interview_id", "question_id");
