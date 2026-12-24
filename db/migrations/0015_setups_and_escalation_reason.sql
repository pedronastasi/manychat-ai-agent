CREATE TABLE "setups" (
	"tenant_id" text NOT NULL,
	"id" text NOT NULL,
	"agent_version" text NOT NULL,
	"model" jsonb NOT NULL,
	"files" jsonb NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setups_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "turns" ADD COLUMN "setup_id" text;--> statement-breakpoint
ALTER TABLE "turns" ADD COLUMN "escalation_reason" text;