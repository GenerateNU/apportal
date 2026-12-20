-- Modify "review_cutoffs" table
ALTER TABLE "public"."review_cutoffs" DROP CONSTRAINT "review_cutoffs_mode_check", ADD CONSTRAINT "review_cutoffs_mode_check" CHECK (mode = ANY (ARRAY['min_score'::text, 'top_n'::text, 'chief_votes'::text]));
