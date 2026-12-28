-- Modify "applications" table
ALTER TABLE "public"."applications" ADD COLUMN "returner_kind" "public"."returner_kind" NULL;

-- Carry each person's kind onto their applications.
UPDATE "public"."applications" AS a SET "returner_kind" = u."returner_kind"
    FROM "public"."users" AS u
WHERE u."nuid" = a."user_nuid" AND u."returner_kind" IS NOT NULL;