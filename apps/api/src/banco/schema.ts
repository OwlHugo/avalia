import type {
  EstadoPost,
  Etapa,
  MotivoPerda,
  PerfilClinica,
  Qualificacao,
  RegrasAgenda,
  Responsavel,
} from '@avalia/dominio'
import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

const id = () => text('id').primaryKey().default(sql`gen_random_uuid()`)
const criadoEm = () => timestamp('criado_em', { withTimezone: true }).notNull().defaultNow()

export const clinicas = pgTable('clinicas', {
  id: id(),
  slug: text('slug').notNull().unique(),
  perfil: jsonb('perfil').$type<PerfilClinica>().notNull(),
  regrasAgenda: jsonb('regras_agenda').$type<RegrasAgenda>().notNull(),
  /** phone_number_id da API oficial do WhatsApp: é por ele que o webhook acha a clínica. */
  whatsappNumeroId: text('whatsapp_numero_id').notNull().unique(),
  /** Chave do formulário do site; pública por natureza, só identifica a clínica. */
  chaveFormulario: text('chave_formulario').notNull().unique(),
  /** sha256 do token do painel. O token em si nunca é guardado. */
  tokenPainelHash: text('token_painel_hash').notNull().unique(),
  criadoEm: criadoEm(),
})

export const ORIGENS = ['whatsapp', 'site', 'meta_lead_ads', 'indicacao'] as const
export type Origem = (typeof ORIGENS)[number]

export const leads = pgTable(
  'leads',
  {
    id: id(),
    clinicaId: text('clinica_id')
      .notNull()
      .references(() => clinicas.id),
    nome: text('nome'),
    telefone: text('telefone').notNull(),
    email: text('email'),
    origem: text('origem').$type<Origem>().notNull(),
    idLeadMeta: text('id_lead_meta'),
    etapa: text('etapa').$type<Etapa>().notNull().default('novo'),
    motivoPerda: text('motivo_perda').$type<MotivoPerda>(),
    /** Valor do orçamento enviado; vai no evento Purchase quando a cirurgia fecha. */
    valorOrcamentoCentavos: integer('valor_orcamento_centavos'),
    qualificacao: jsonb('qualificacao').$type<Qualificacao>().notNull().default({}),
    /** A equipe assumiu a conversa: a IA não responde até alguém religar. */
    iaPausada: boolean('ia_pausada').notNull().default(false),
    /** Motivo da última transferência para a equipe, para o painel destacar. */
    alerta: text('alerta'),
    descadastrado: boolean('descadastrado').notNull().default(false),
    ultimaMensagemEm: timestamp('ultima_mensagem_em', { withTimezone: true }),
    criadoEm: criadoEm(),
  },
  (t) => [uniqueIndex('leads_clinica_telefone').on(t.clinicaId, t.telefone)],
)

export const AUTORES = ['paciente', 'ia', 'equipe'] as const
export type Autor = (typeof AUTORES)[number]

export const mensagens = pgTable(
  'mensagens',
  {
    id: id(),
    clinicaId: text('clinica_id')
      .notNull()
      .references(() => clinicas.id),
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id),
    autor: text('autor').$type<Autor>().notNull(),
    texto: text('texto').notNull(),
    /** wamid do WhatsApp: a Meta reenvia webhook, então a mesma mensagem pode chegar duas vezes. */
    idExterno: text('id_externo').unique(),
    /** Para mensagem da IA que foi barrada: regras feridas e motivo da transferência. */
    detalhe: jsonb('detalhe').$type<Record<string, unknown>>(),
    criadoEm: criadoEm(),
  },
  (t) => [index('mensagens_lead').on(t.leadId, t.criadoEm)],
)

export const STATUS_CONSULTA = [
  'agendada',
  'confirmada',
  'compareceu',
  'faltou',
  'cancelada',
] as const
export type StatusConsulta = (typeof STATUS_CONSULTA)[number]

export const consultas = pgTable(
  'consultas',
  {
    id: id(),
    clinicaId: text('clinica_id')
      .notNull()
      .references(() => clinicas.id),
    leadId: text('lead_id')
      .notNull()
      .references(() => leads.id),
    inicio: timestamp('inicio', { withTimezone: true }).notNull(),
    fim: timestamp('fim', { withTimezone: true }).notNull(),
    status: text('status').$type<StatusConsulta>().notNull().default('agendada'),
    criadoEm: criadoEm(),
  },
  (t) => [index('consultas_clinica_inicio').on(t.clinicaId, t.inicio)],
)

export const TIPOS_TAREFA = ['responder', 'enviar_whatsapp', 'lembrete', 'conversao'] as const
export type TipoTarefa = (typeof TIPOS_TAREFA)[number]

/** Fila no próprio banco (outbox): a tarefa nasce na mesma transação do fato que a gerou. */
export const tarefas = pgTable(
  'tarefas',
  {
    id: id(),
    clinicaId: text('clinica_id')
      .notNull()
      .references(() => clinicas.id),
    tipo: text('tipo').$type<TipoTarefa>().notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    /** Idempotência: a mesma tarefa enfileirada duas vezes vira uma só. */
    chave: text('chave').notNull().unique(),
    executarEm: timestamp('executar_em', { withTimezone: true }).notNull().defaultNow(),
    tentativas: integer('tentativas').notNull().default(0),
    status: text('status').$type<'pendente' | 'feita' | 'falhou'>().notNull().default('pendente'),
    erro: text('erro'),
    criadoEm: criadoEm(),
  },
  (t) => [index('tarefas_pendentes').on(t.status, t.executarEm)],
)

export const posts = pgTable(
  'posts',
  {
    id: id(),
    clinicaId: text('clinica_id')
      .notNull()
      .references(() => clinicas.id),
    slug: text('slug').notNull(),
    titulo: text('titulo').notNull(),
    resumo: text('resumo').notNull(),
    corpo: text('corpo').notNull(),
    estado: text('estado').$type<EstadoPost>().notNull().default('rascunho'),
    geradoPorIa: boolean('gerado_por_ia').notNull().default(false),
    revisadoPor: text('revisado_por'),
    responsavel: jsonb('responsavel').$type<Responsavel>(),
    publicadoEm: timestamp('publicado_em', { withTimezone: true }),
    criadoEm: criadoEm(),
  },
  (t) => [uniqueIndex('posts_clinica_slug').on(t.clinicaId, t.slug)],
)
