CREATE TABLE "clinicas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"perfil" jsonb NOT NULL,
	"regras_agenda" jsonb NOT NULL,
	"whatsapp_numero_id" text NOT NULL,
	"chave_formulario" text NOT NULL,
	"token_painel_hash" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinicas_slug_unique" UNIQUE("slug"),
	CONSTRAINT "clinicas_whatsapp_numero_id_unique" UNIQUE("whatsapp_numero_id"),
	CONSTRAINT "clinicas_chave_formulario_unique" UNIQUE("chave_formulario"),
	CONSTRAINT "clinicas_token_painel_hash_unique" UNIQUE("token_painel_hash")
);
--> statement-breakpoint
CREATE TABLE "consultas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinica_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'agendada' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinica_id" text NOT NULL,
	"nome" text,
	"telefone" text NOT NULL,
	"email" text,
	"origem" text NOT NULL,
	"id_lead_meta" text,
	"etapa" text DEFAULT 'novo' NOT NULL,
	"motivo_perda" text,
	"valor_orcamento_centavos" integer,
	"qualificacao" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ia_pausada" boolean DEFAULT false NOT NULL,
	"alerta" text,
	"descadastrado" boolean DEFAULT false NOT NULL,
	"ultima_mensagem_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensagens" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinica_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"autor" text NOT NULL,
	"texto" text NOT NULL,
	"id_externo" text,
	"detalhe" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mensagens_id_externo_unique" UNIQUE("id_externo")
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinica_id" text NOT NULL,
	"slug" text NOT NULL,
	"titulo" text NOT NULL,
	"resumo" text NOT NULL,
	"corpo" text NOT NULL,
	"estado" text DEFAULT 'rascunho' NOT NULL,
	"gerado_por_ia" boolean DEFAULT false NOT NULL,
	"revisado_por" text,
	"responsavel" jsonb,
	"publicado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tarefas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinica_id" text NOT NULL,
	"tipo" text NOT NULL,
	"payload" jsonb NOT NULL,
	"chave" text NOT NULL,
	"executar_em" timestamp with time zone DEFAULT now() NOT NULL,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tarefas_chave_unique" UNIQUE("chave")
);
--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_clinica_id_clinicas_id_fk" FOREIGN KEY ("clinica_id") REFERENCES "public"."clinicas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_clinica_id_clinicas_id_fk" FOREIGN KEY ("clinica_id") REFERENCES "public"."clinicas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_clinica_id_clinicas_id_fk" FOREIGN KEY ("clinica_id") REFERENCES "public"."clinicas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_clinica_id_clinicas_id_fk" FOREIGN KEY ("clinica_id") REFERENCES "public"."clinicas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_clinica_id_clinicas_id_fk" FOREIGN KEY ("clinica_id") REFERENCES "public"."clinicas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultas_clinica_inicio" ON "consultas" USING btree ("clinica_id","inicio");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_clinica_telefone" ON "leads" USING btree ("clinica_id","telefone");--> statement-breakpoint
CREATE INDEX "mensagens_lead" ON "mensagens" USING btree ("lead_id","criado_em");--> statement-breakpoint
CREATE UNIQUE INDEX "posts_clinica_slug" ON "posts" USING btree ("clinica_id","slug");--> statement-breakpoint
CREATE INDEX "tarefas_pendentes" ON "tarefas" USING btree ("status","executar_em");