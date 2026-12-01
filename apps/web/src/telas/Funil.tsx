import { ETAPAS, type Etapa, temperatura } from '@avalia/dominio'
import { useMemo } from 'react'
import { type Lead, painel } from '../api.ts'
import { ALERTA, MOTIVO_PERDA, NOME_ETAPA, ORIGEM, PRAZO } from '../textos.ts'
import { formatarReais, tempoAtras, useDados } from '../util.ts'

interface Props {
  readonly abrir: (id: string) => void
  readonly versao: number
}

export const Funil = ({ abrir, versao }: Props) => {
  const { dados: leads, erro } = useDados(() => painel<Lead[]>('/leads'), versao)
  const porEtapa = useMemo(() => {
    const mapa = new Map<Etapa, Lead[]>(ETAPAS.map((e) => [e, []]))
    for (const l of leads ?? []) mapa.get(l.etapa)?.push(l)
    // Quem precisa da equipe sobe para o topo da coluna.
    for (const lista of mapa.values())
      lista.sort((a, b) => Number(Boolean(b.alerta)) - Number(Boolean(a.alerta)))
    return mapa
  }, [leads])

  if (erro) return <p className="erro">Não deu para carregar o funil: {erro}</p>
  if (!leads) return <p className="vazio">Carregando…</p>

  const ativos = leads.filter((l) => l.etapa !== 'fechado' && l.etapa !== 'perdido')
  const alertas = leads.filter((l) => l.alerta)
  const agendados = porEtapa.get('avaliacao_agendada')?.length ?? 0
  const fechados = leads.filter((l) => l.etapa === 'fechado')
  const faturado = fechados.reduce((s, l) => s + (l.valorOrcamentoCentavos ?? 0), 0)
  const conversao = leads.length ? Math.round((fechados.length / leads.length) * 100) : 0

  return (
    <>
      <div className="cabeca">
        <div>
          <h1>Funil</h1>
          <p>
            Do primeiro contato à cirurgia fechada. A IA responde e qualifica; a equipe entra quando
            precisa.
          </p>
        </div>
      </div>
      <div className="kpis">
        <div className="kpi">
          <span>Leads em andamento</span>
          <strong>{ativos.length}</strong>
          <small>sem contar os encerrados</small>
        </div>
        <div className="kpi">
          <span>Pedem a equipe</span>
          <strong style={{ color: alertas.length ? 'var(--ambar)' : undefined }}>
            {alertas.length}
          </strong>
          <small>{alertas.length ? 'a IA parou e espera alguém da equipe' : 'nada pendente'}</small>
        </div>
        <div className="kpi">
          <span>Avaliações marcadas</span>
          <strong>{agendados}</strong>
          <small>com confirmação automática</small>
        </div>
        <div className="kpi">
          <span>Cirurgias fechadas</span>
          <strong>{formatarReais(faturado)}</strong>
          <small>{conversao}% dos leads viraram cirurgia</small>
        </div>
      </div>
      <div className="funil">
        {COLUNAS.map(({ titulo, etapas }) => {
          const lista = etapas.flatMap((e) => porEtapa.get(e) ?? [])
          return (
            <section key={titulo} className="coluna" aria-label={titulo}>
              <h3>
                {titulo} <span className="num">{lista.length}</span>
              </h3>
              {lista.length === 0 && <div className="vazio">Ninguém aqui</div>}
              {lista.map((l) => (
                <CartaoLead key={l.id} lead={l} abrir={abrir} />
              ))}
            </section>
          )
        })}
      </div>
    </>
  )
}

const COLUNAS: readonly { titulo: string; etapas: readonly Etapa[] }[] = [
  ...ETAPAS.filter((e) => e !== 'fechado' && e !== 'perdido').map((e) => ({
    titulo: NOME_ETAPA[e],
    etapas: [e],
  })),
  { titulo: 'Encerrados', etapas: ['fechado', 'perdido'] },
]

const CartaoLead = ({ lead, abrir }: { lead: Lead; abrir: (id: string) => void }) => {
  const q = lead.qualificacao
  const temp = temperatura(q)
  return (
    <button
      type="button"
      className="cartao"
      data-alerta={Boolean(lead.alerta)}
      onClick={() => abrir(lead.id)}
    >
      <div className="topo">
        <span className="nome">{lead.nome ?? 'Sem nome'}</span>
      </div>
      <div className="topo sub">
        <span>{q.procedimento ?? 'procedimento ?'}</span>
        {lead.valorOrcamentoCentavos !== null ? (
          <span className="valor">{formatarReais(lead.valorOrcamentoCentavos)}</span>
        ) : (
          <span className="quando">{tempoAtras(lead.ultimaMensagemEm ?? lead.criadoEm)}</span>
        )}
      </div>
      {lead.alerta && <div className="alerta-linha">⚠ {ALERTA[lead.alerta] ?? lead.alerta}</div>}
      <div className="chips">
        {lead.etapa === 'fechado' && <span className="chip fechado">cirurgia fechada</span>}
        {lead.motivoPerda && (
          <span className="chip">perdido · {MOTIVO_PERDA[lead.motivoPerda]}</span>
        )}
        {temp === 'quente' && lead.etapa !== 'fechado' && (
          <span className="chip quente">quente</span>
        )}
        {q.prazo && lead.etapa !== 'fechado' && (
          <span className="chip" title="Quando pensa em operar">
            ⏱ {PRAZO[q.prazo]}
          </span>
        )}
        {lead.iaPausada && !lead.alerta && lead.etapa !== 'fechado' && (
          <span className="chip">IA pausada</span>
        )}
        <span className="chip">{ORIGEM[lead.origem]}</span>
      </div>
    </button>
  )
}
