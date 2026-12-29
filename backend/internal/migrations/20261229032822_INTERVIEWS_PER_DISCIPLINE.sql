-- Modify "interview_routes" table
ALTER TABLE "public"."interview_routes" DROP CONSTRAINT "interview_routes_pkey", ADD PRIMARY KEY ("application_id", "option");
-- Drop index "interview_script_cycle_id_role_id_key" from table: "interview_script"
DROP INDEX "public"."interview_script_cycle_id_role_id_key";
-- Modify "interview_script" table
ALTER TABLE "public"."interview_script" ADD COLUMN "name" text NOT NULL DEFAULT '';
-- Create index "interview_script_cycle_id_role_id_name_key" to table: "interview_script"
CREATE UNIQUE INDEX "interview_script_cycle_id_role_id_name_key" ON "public"."interview_script" ("cycle_id", "role_id", "name");
-- Drop index "interviews_application_id_key" from table: "interviews"
DROP INDEX "public"."interviews_application_id_key";
-- Modify "interviews" table
ALTER TABLE "public"."interviews" ADD COLUMN "route_option" text NOT NULL DEFAULT '', ADD COLUMN "script_id" uuid NULL, ADD CONSTRAINT "fk_interviews_script" FOREIGN KEY ("script_id") REFERENCES "public"."interview_script" ("id") ON UPDATE NO ACTION ON DELETE SET NULL;
-- Create index "interviews_application_id_route_option_key" to table: "interviews"
CREATE UNIQUE INDEX "interviews_application_id_route_option_key" ON "public"."interviews" ("application_id", "route_option");
-- Existing interviews take the option their applicant was already routed to
UPDATE "public"."interviews" i SET "route_option" = r."option" FROM "public"."interview_routes" r WHERE r."application_id" = i."application_id";
