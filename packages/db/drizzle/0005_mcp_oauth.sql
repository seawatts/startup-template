CREATE TABLE "startup_template"."oauthCodes" (
	"challenge" text NOT NULL,
	"clientHash" text NOT NULL,
	"clientName" text NOT NULL,
	"codeHash" text PRIMARY KEY NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"organizationId" varchar(128) NOT NULL,
	"redirectUri" text NOT NULL,
	"userId" varchar(128) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "startup_template"."oauthTokens" (
	"apiKeyId" varchar(128) NOT NULL,
	"clientHash" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"organizationId" varchar(128) NOT NULL,
	"refresh" boolean NOT NULL,
	"spentAt" timestamp with time zone,
	"tokenHash" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "startup_template"."oauthCodes" ADD CONSTRAINT "oauthCodes_organizationId_organization_id_fk" FOREIGN KEY ("organizationId") REFERENCES "startup_template"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "startup_template"."oauthCodes" ADD CONSTRAINT "oauthCodes_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "startup_template"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "startup_template"."oauthTokens" ADD CONSTRAINT "oauthTokens_apiKeyId_apiKeys_id_fk" FOREIGN KEY ("apiKeyId") REFERENCES "startup_template"."apiKeys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "startup_template"."oauthTokens" ADD CONSTRAINT "oauthTokens_organizationId_organization_id_fk" FOREIGN KEY ("organizationId") REFERENCES "startup_template"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oauthTokens_apiKeyId_idx" ON "startup_template"."oauthTokens" USING btree ("apiKeyId");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "startup_template"."oauthCodes", "startup_template"."oauthTokens" TO "startup_template_web";
--> statement-breakpoint
ALTER TABLE "startup_template"."oauthCodes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "startup_template"."oauthCodes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_access ON "startup_template"."oauthCodes"
	USING ("organizationId" = nullif(current_setting('app.tenant_id', true), ''))
	WITH CHECK ("organizationId" = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
ALTER TABLE "startup_template"."oauthTokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "startup_template"."oauthTokens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_access ON "startup_template"."oauthTokens"
	USING ("organizationId" = nullif(current_setting('app.tenant_id', true), ''))
	WITH CHECK ("organizationId" = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
-- An app brings a code or a token before its organization is known; these
-- answer with the organization id and nothing else, as the API key lookup
-- does (migration 0002). Only hashes are stored and asked for.
CREATE FUNCTION "startup_template".oauth_code_tenant(code_hash text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
	SELECT "organizationId" FROM "startup_template"."oauthCodes" WHERE "codeHash" = code_hash LIMIT 1;
$$;
--> statement-breakpoint
CREATE FUNCTION "startup_template".oauth_token_tenant(token_hash text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
	SELECT "organizationId" FROM "startup_template"."oauthTokens" WHERE "tokenHash" = token_hash LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "startup_template".oauth_code_tenant(text), "startup_template".oauth_token_tenant(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "startup_template".oauth_code_tenant(text), "startup_template".oauth_token_tenant(text) TO "startup_template_web";
