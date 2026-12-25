-- Create enum type "returner_kind"
CREATE TYPE "public"."returner_kind" AS ENUM ('generate', 'software', 'data', 'games', 'hardware', 'orgstrat');
-- Modify "users" table
ALTER TABLE "public"."users" ADD COLUMN "returner_kind" "public"."returner_kind" NULL;
-- Carry over the old flag.
UPDATE "public"."users" SET "returner_kind" = 'generate' WHERE "returner";
