-- Modify "questions" table
ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_max_words_check" CHECK ((max_words IS NULL) OR (max_words > 0)), ADD COLUMN "max_words" integer NULL;
