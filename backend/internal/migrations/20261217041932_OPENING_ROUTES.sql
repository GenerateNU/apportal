-- Create "opening_route_groups" table
CREATE TABLE "public"."opening_route_groups" (
  "role_id" uuid NOT NULL,
  "option" text NOT NULL,
  "group_id" uuid NOT NULL,
  PRIMARY KEY ("role_id", "option", "group_id"),
  CONSTRAINT "fk_opening_route_groups_group" FOREIGN KEY ("group_id") REFERENCES "public"."staff_groups" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_opening_route_groups_role" FOREIGN KEY ("role_id") REFERENCES "public"."roles" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "idx_opening_route_groups_group" to table: "opening_route_groups"
CREATE INDEX "idx_opening_route_groups_group" ON "public"."opening_route_groups" ("group_id");
-- Create "opening_routes" table
CREATE TABLE "public"."opening_routes" (
  "role_id" uuid NOT NULL,
  "cycle_id" uuid NOT NULL,
  "question_id" uuid NOT NULL,
  PRIMARY KEY ("role_id"),
  CONSTRAINT "fk_opening_routes_cycle" FOREIGN KEY ("cycle_id") REFERENCES "public"."cycles" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_opening_routes_question" FOREIGN KEY ("question_id") REFERENCES "public"."questions" ("id") ON UPDATE NO ACTION ON DELETE CASCADE,
  CONSTRAINT "fk_opening_routes_role" FOREIGN KEY ("role_id") REFERENCES "public"."roles" ("id") ON UPDATE NO ACTION ON DELETE CASCADE
);
-- Create index "idx_opening_routes_cycle" to table: "opening_routes"
CREATE INDEX "idx_opening_routes_cycle" ON "public"."opening_routes" ("cycle_id");
-- Create index "idx_opening_routes_question" to table: "opening_routes"
CREATE INDEX "idx_opening_routes_question" ON "public"."opening_routes" ("question_id");
