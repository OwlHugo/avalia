import { ETAPAS, type Etapa, temperatura } from '@avalia/dominio'
import {
  ArrowRight,
  CircleCheck,
  CircleX,
  Globe,
  Megaphone,
  MessageCircle,
  Search,
  Siren,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { type CSSProperties, useMemo, useState } from 'react'
import { type Lead, painel } from '../api.ts'
import { ALERTA, ALERTA_CURTO, MOTIVO_PERDA, NOME_ETAPA, ORIGEM, PRAZO } from '../textos.ts'
import { formatarReais, tempoAtras, useDados } from '../util.ts'

interface Props {
  readonly abrir: (id: string) => void
  readonly versao: number
}

const URGENTE = new Set(['urgencia', 'pos_operatorio'])
const ATIVAS = ETAPAS.filter((e) => e !== 'fechado' && e !== 'perdido')

const iniciais = (nome: string | null) =>
  (nome ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

const quando = (l: Lead) => l.ultimaMensagemEm ?? l.criadoEm

export const Funil = ({ abrir, versao }: Props) => {
  const { dados: leads, erro } = useDados(() => painel<Lead[]>('/leads'), versao)
  const [busca, setBusca] = useState('')

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return leads ?? []
    return (leads ?? []).filter((l) =>
      `${l.nome ?? ''} ${l.qualificacao.procedimento ?? ''} ${l.telefone}`
        .toLowerCase()
        .includes(termo),
    )
  }, [leads, busca])

  const porEtapa = useMemo(() => {
    const mapa = new Map<Etapa, Lead[]>(ETAPAS.map((e) => [e, []]))
    for (const l of filtrados) mapa.get(l.etapa)?.push(l)
    // Quem precisa da equipe sobe para o topo da coluna; depois, o mais recente.
    for (const lista of mapa.values())
      lista.sort(
        (a, b) =>
          Number(Boolean(b.alerta)) - Number(Boolean(a.alerta)) ||
          quando(b).localeCompare(quando(a)),
      )
    return mapa
  }, [filtrados])

  if (erro) return <p className="erro">Não deu para carregar o funil: {erro}</p>
  if (!leads) return <p className="vazio">Carregando o funil…</p>

  const fila = leads
    .filter((l) => l.alerta)
    .sort(
      (a, b) =>
        Number(URGENTE.has(b.alerta ?? '')) - Number(URGENTE.has(a.alerta ?? '')) ||
        quando(a).localeCompare(quando(b)),
    )

  return (
    <>
      <div className="cabeca">
        <div>
          <h1>Funil</h1>
          <p>A IA responde e qualifica. Quando ela para, a conversa aparece aqui em cima.</p>
        </div>
        <div className="ferramentas">
          <label className="busca">
            <Search size={15} className="icone" />
            <input
              className="entrada"
              placeholder="Buscar paciente"
              aria-label="Buscar paciente ou procedimento"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
        </div>
      </div>

      {fila.length > 0 && (
        <section className="fila" aria-label="Esperando a equipe">
          <h2>
            <UserRound size={17} className="icone" />
            {fila.length === 1
              ? '1 conversa espera alguém da equipe'
              : `${fila.length} conversas esperam alguém da equipe`}
          </h2>
          <div className="fila-itens">
            {fila.slice(0, 3).map((l) => (
              <button key={l.id} type="button" className="fila-item" onClick={() => abrir(l.id)}>
                {l.nome && !l.nome.startsWith('Visitante') ? (
                  <span className="iniciais">{iniciais(l.nome)}</span>
                ) : (
                  <span className="iniciais">
                    <UserRound size={14} />
                  </span>
                )}
                <span className="texto">
                  <b>{l.nome ?? 'Sem nome'}</b>
                  <small className={URGENTE.has(l.alerta ?? '') ? 'urgente' : undefined}>
                    {ALERTA_CURTO[l.alerta ?? ''] ?? l.alerta}
                  </small>
                </span>
                <span className="quando">{tempoAtras(quando(l))}</span>
                <ArrowRight size={15} className="icone seta" />
              </button>
            ))}
            {fila.length > 3 && (
              <span className="fila-mais">e mais {fila.length - 3} no quadro abaixo</span>
            )}
          </div>
        </section>
      )}

      <h2 className="titulo-regua">Quantos já passaram por cada etapa</h2>
      <Regua leads={leads} />
      <h2 className="titulo-regua">Onde cada um está agora</h2>

      <div className="funil">
        {COLUNAS.map(({ titulo, etapas }) => {
          const lista = etapas.flatMap((e) => porEtapa.get(e) ?? [])
          const soma = lista.reduce(
            (s, l) => s + (l.etapa === 'perdido' ? 0 : (l.valorOrcamentoCentavos ?? 0)),
            0,
          )
          return (
            <section key={titulo} className="coluna" aria-label={titulo}>
              <h3>
                {titulo} <span className="num">{lista.length}</span>
                {soma > 0 && <span className="soma valor">{formatarReais(soma)}</span>}
              </h3>
              {lista.length === 0 && (
                <div className="vazio">{busca ? 'Nada com essa busca' : 'Ninguém aqui agora'}</div>
              )}
              <ListaColuna lista={lista} abrir={abrir} />
            </section>
          )
        })}
      </div>
      <Encerrados
        leads={[...(porEtapa.get('fechado') ?? []), ...(porEtapa.get('perdido') ?? [])]}
        abrir={abrir}
      />
    </>
  )
}

const LIMITE_COLUNA = 4

/** Coluna mostra os 4 primeiros (quem espera a equipe vem antes); o resto abre no clique. */
const ListaColuna = ({ lista, abrir }: { lista: Lead[]; abrir: (id: string) => void }) => {
  const [aberta, setAberta] = useState(false)
  const visiveis = aberta ? lista : lista.slice(0, LIMITE_COLUNA)
  const resto = lista.length - visiveis.length
  return (
    <>
      {visiveis.map((l) => (
        <CartaoLead key={l.id} lead={l} abrir={abrir} />
      ))}
      {resto > 0 && (
        <button type="button" className="mais-cartoes" onClick={() => setAberta(true)}>
          Mostrar mais {resto}
        </button>
      )}
    </>
  )
}

/** Fechados e perdidos não precisam de coluna: ficam numa linha embaixo do quadro. */
const Encerrados = ({ leads, abrir }: { leads: Lead[]; abrir: (id: string) => void }) => {
  if (leads.length === 0) return null
  return (
    <section className="encerrados" aria-label="Encerrados">
      <h3>Encerrados</h3>
      <div className="encerrados-itens">
        {leads.map((l) => (
          <button key={l.id} type="button" className="encerrado" onClick={() => abrir(l.id)}>
            {l.etapa === 'fechado' ? (
              <CircleCheck size={14} className="icone ganho" />
            ) : (
              <CircleX size={14} className="icone" />
            )}
            <b>{l.nome ?? 'Sem nome'}</b>
            <span>
              {l.etapa === 'fechado'
                ? `${l.qualificacao.procedimento ?? 'cirurgia'}, ${formatarReais(l.valorOrcamentoCentavos ?? 0)}`
                : `perdido, ${(MOTIVO_PERDA[l.motivoPerda ?? ''] ?? 'sem motivo').toLowerCase()}`}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** Quantos leads chegaram até cada etapa e quanto passou da anterior. */
const Regua = ({ leads }: { leads: Lead[] }) => {
  const indice = (e: Etapa) => (e === 'perdido' ? 0 : ETAPAS.indexOf(e))
  const alcance = (e: Etapa) => leads.filter((l) => indice(l.etapa) >= ETAPAS.indexOf(e)).length
  const etapas: Etapa[] = [...ATIVAS, 'fechado']
  const faturado = leads
    .filter((l) => l.etapa === 'fechado')
    .reduce((s, l) => s + (l.valorOrcamentoCentavos ?? 0), 0)
  return (
    <section
      className="regua"
      style={{ '--etapas': etapas.length } as CSSProperties}
      aria-label="Quantos leads já chegaram a cada etapa"
      title="Quantos leads já chegaram a cada etapa (o quadro abaixo mostra onde cada um está agora)"
    >
      {etapas.map((e, i) => {
        const n = alcance(e)
        const ganho = e === 'fechado'
        const pct = leads.length ? Math.round((n / leads.length) * 100) : 0
        let passagem = `${pct}% dos leads`
        if (i === 0) passagem = 'todos os leads'
        if (ganho) passagem = faturado > 0 ? `${pct}%, ${formatarReais(faturado)}` : 'nenhuma ainda'
        return (
          <div key={e} className={ganho ? 'ganho' : undefined}>
            <div className="nome-etapa">{i === 0 ? 'Entraram' : NOME_ETAPA[e]}</div>
            <strong>{n}</strong>
            <div className="passagem">{passagem}</div>
            <span
              className="barra"
              style={{ width: `${leads.length ? Math.round((n / leads.length) * 100) : 0}%` }}
            />
          </div>
        )
      })}
    </section>
  )
}

const COLUNAS: readonly { titulo: string; etapas: readonly Etapa[] }[] = ATIVAS.map((e) => ({
  titulo: NOME_ETAPA[e],
  etapas: [e],
}))

const ICONE_CANAL = {
  whatsapp: MessageCircle,
  site: Globe,
  meta_lead_ads: Megaphone,
  indicacao: UsersRound,
} as const

const CartaoLead = ({ lead, abrir }: { lead: Lead; abrir: (id: string) => void }) => {
  const q = lead.qualificacao
  const quente = temperatura(q) === 'quente'
  const Canal = ICONE_CANAL[lead.origem]
  return (
    <button
      type="button"
      className="cartao"
      data-alerta={Boolean(lead.alerta)}
      onClick={() => abrir(lead.id)}
    >
      <div className="topo">
        <span className={`nome${lead.nome ? '' : ' sem'}`}>{lead.nome ?? 'Sem nome'}</span>
        <span className="quando">{tempoAtras(quando(lead))}</span>
      </div>
      <div className="sub">
        <span>{q.procedimento ?? 'procedimento a definir'}</span>
        {lead.valorOrcamentoCentavos !== null && (
          <span className="valor">{formatarReais(lead.valorOrcamentoCentavos)}</span>
        )}
      </div>
      <div className="meta">
        <span className="canal-rotulo">
          <Canal size={13} className="icone" /> {ORIGEM[lead.origem]}
        </span>
        {q.prazo && (
          <span className={quente ? 'prazo quente' : 'prazo'} title="Quando pensa em operar">
            {quente && <span className="ponto-quente" />}
            {q.prazo === 'so_pesquisando' ? 'só pesquisando' : `opera em ${PRAZO[q.prazo]}`}
          </span>
        )}
      </div>
      {lead.alerta ? (
        <div
          className={`alerta-linha${URGENTE.has(lead.alerta) ? ' urgente' : ''}`}
          title={ALERTA[lead.alerta] ?? lead.alerta}
        >
          <Siren size={13} className="icone" style={{ marginTop: 1 }} />
          {ALERTA_CURTO[lead.alerta] ?? lead.alerta}
        </div>
      ) : (
        lead.iaPausada && (
          <div className="dono equipe">
            <UserRound size={13} /> Com a equipe
          </div>
        )
      )}
    </button>
  )
}
