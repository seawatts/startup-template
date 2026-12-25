CREATE TABLE "startup_template"."schedules" (
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"dueAt" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"organizationId" varchar(128) NOT NULL,
	"startedAt" timestamp with time zone,
	"subjectId" text NOT NULL,
	"token" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedules_organizationId_kind_subjectId_pk" PRIMARY KEY("organizationId","kind","subjectId")
);
--> statement-breakpoint
ALTER TABLE "startup_template"."schedules" ADD CONSTRAINT "schedules_organizationId_organization_id_fk" FOREIGN KEY ("organizationId") REFERENCES "startup_template"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedules_dueAt_idx" ON "startup_template"."schedules" USING btree ("dueAt");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "startup_template"."schedules" TO "startup_template_web", "startup_template_worker";
--> statement-breakpoint
ALTER TABLE "startup_template"."schedules" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "startup_template"."schedules" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_access ON "startup_template"."schedules"
	USING ("organizationId" = nullif(current_setting('app.tenant_id', true), ''))
	WITH CHECK ("organizationId" = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
-- The organizations the schedule reconciliation must visit: a schedule whose
-- chain never started, or one whose chain has shown no sign of life for a
-- day past its date or a day past its longest sleep. Organization ids only;
-- the reconciliation then reads the rows inside each organization. The
-- thresholds match packages/api/src/schedules/run.ts.
CREATE FUNCTION "startup_template".schedule_repair_tenants(as_of timestamp with time zone)
RETURNS TABLE(organization_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
	SELECT DISTINCT "organizationId"::text FROM "startup_template"."schedules"
	WHERE "updatedAt" < as_of - interval '10 minutes'
		AND ("startedAt" IS NULL
			OR ("dueAt" < as_of - interval '1 day' AND "startedAt" < as_of - interval '1 day')
			OR "startedAt" < as_of - interval '8 days');
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "startup_template".schedule_repair_tenants(timestamp with time zone) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "startup_template".schedule_repair_tenants(timestamp with time zone) TO "startup_template_worker";
