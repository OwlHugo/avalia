import { type Etapa, MOTIVOS_PERDA, type MotivoPerda, type Regra } from '@avalia/dominio'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { type Consulta, ErroApi, type Horario, type Lead, type Mensagem, painel } from '../api.ts'
import {
  ALERTA,
  EXPLICACAO,
  MOTIVO_PERDA,
  NOME_ETAPA,
  ORIGEM,
  PRAZO,
  REGRA_CURTA,
} from '../textos.ts'
import {
  formatarDataHora,
  formatarHora,
  formatarReais,
  telefoneLegivel,
  useDados,
} from '../util.ts'

interface Detalhe {
  lead: Lead
  mensagens: Mensagem[]
  consultas: Consulta[]
}

const PROXIMAS: Partial<Record<Etapa, Etapa>> = {
  avaliacao_agendada: 'compareceu',
  compareceu: 'orcamento_enviado',
  orcamento_enviado: 'fechado',
  perdido: 'em_atendimento',
}

export const GavetaLead = ({
  id,
  fechar,
  mudou,
}: {
  id: string
  fechar: () => void
  mudou: () => void
}) => {
  const { dados, erro, recarregar } = useDados(() => painel<Detalhe>(`/leads/${id}`), id)
  const [acao, setAcao] = useState<'agendar' | 'perder' | 'orcamento'>()
  const [ocupado, setOcupado] = useState(false)
  const [problema, setProblema] = useState<string>()
  const fim = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [fechar])
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chegam mensagens novas
  useEffect(() => {
    fim.current?.scrollIntoView()
  }, [dados?.mensagens.length])

  const executar = async (f: () => Promise<unknown>) => {
    setOcupado(true)
    setProblema(undefined)
    try {
      await f()
      setAcao(undefined)
      await recarregar()
      mudou()
    } catch (e) {
      setProblema(e instanceof ErroApi ? e.message : 'Algo deu errado. Tente de novo.')
    } finally {
      setOcupado(false)
    }
  }

  const mover = (para: Etapa, extra: { motivoPerda?: MotivoPerda; valorCentavos?: number } = {}) =>
    executar(() => painel(`/leads/${id}/etapa`, { method: 'POST', body: { para, ...extra } }))

  return (
    <div className="fundo-gaveta">
      <button type="button" className="fundo-clique" aria-label="Fechar" onClick={fechar} />
      <aside className="gaveta" aria-label="Lead">
        {!dados ? (
          <div className="gaveta-cabeca">
            {erro ? <p className="erro">{erro}</p> : <p className="vazio">Carregando…</p>}
          </div>
        ) : (
          <>
            <Cabeca d={dados} fechar={fechar} />
            <div className="conversa">
              {dados.mensagens.map((m) => (
                <Bolha key={m.id} m={m} />
              ))}
              <div ref={fim} />
            </div>
            <div className="gaveta-pe">
              {problema && <p className="erro">{problema}</p>}
              {acao === 'agendar' && (
                <Agendar
                  ocupado={ocupado}
                  escolher={(h) =>
                    executar(() =>
                      painel(`/leads/${id}/consultas`, {
                        method: 'POST',
                        body: { inicio: h.inicio },
                      }),
                    )
                  }
                />
              )}
              {acao === 'perder' && (
                <div className="linha-acoes">
                  {MOTIVOS_PERDA.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="botao pequeno"
                      disabled={ocupado}
                      onClick={() => mover('perdido', { motivoPerda: m })}
                    >
                      {MOTIVO_PERDA[m]}
                    </button>
                  ))}
                </div>
              )}
              {acao === 'orcamento' && (
                <Orcamento
                  ocupado={ocupado}
                  enviar={(v) => mover('orcamento_enviado', { valorCentavos: v })}
                />
              )}
              <Acoes
                d={dados}
                ocupado={ocupado}
                acao={acao}
                setAcao={setAcao}
                mover={mover}
                religarIa={() =>
                  executar(() =>
                    painel(`/leads/${id}/ia`, { method: 'POST', body: { ligada: true } }),
                  )
                }
              />
              <Responder
                ocupado={ocupado}
                enviar={(texto) =>
                  executar(() =>
                    painel(`/leads/${id}/mensagens`, { method: 'POST', body: { texto } }),
                  )
                }
              />
            </div>
          </>
        )}
      </aside>
    </div>
  )
}

const Cabeca = ({ d, fechar }: { d: Detalhe; fechar: () => void }) => {
  const { lead } = d
  const q = lead.qualificacao
  const proxima = d.consultas.find((c) => c.status === 'agendada' || c.status === 'confirmada')
  return (
    <div className="gaveta-cabeca">
      <div className="linha">
        <div>
          <h2>{lead.nome ?? 'Sem nome'}</h2>
          <div className="sub" style={{ color: 'var(--suave)' }}>
            {telefoneLegivel(lead.telefone)} · {ORIGEM[lead.origem]} · {NOME_ETAPA[lead.etapa]}
            {lead.motivoPerda && ` (${MOTIVO_PERDA[lead.motivoPerda]})`}
          </div>
        </div>
        <button type="button" className="botao pequeno" onClick={fechar} aria-label="Fechar">
          Esc
        </button>
      </div>
      <div className="chips">
        <span className="chip">{q.procedimento ?? 'procedimento ?'}</span>
        <span className="chip">{q.prazo ? PRAZO[q.prazo] : 'prazo ?'}</span>
        <span className="chip">{q.cidade ?? 'cidade ?'}</span>
        {lead.valorOrcamentoCentavos !== null && (
          <span className="chip">orçamento {formatarReais(lead.valorOrcamentoCentavos)}</span>
        )}
        {proxima && (
          <span className="chip quente">avaliação {formatarDataHora(proxima.inicio)}</span>
        )}
      </div>
      {lead.alerta && (
        <div className="aviso">
          {ALERTA[lead.alerta] ?? lead.alerta}. A IA parou de responder a este lead até alguém da
          equipe assumir.
        </div>
      )}
      {lead.descadastrado && <div className="aviso">Pediu para não receber mais mensagens.</div>}
    </div>
  )
}

const Bolha = ({ m }: { m: Mensagem }) => {
  const saida = m.autor !== 'paciente'
  const autor = m.autor === 'ia' ? 'IA' : m.autor === 'equipe' ? 'Equipe' : 'Paciente'
  return (
    <>
      {m.detalhe?.respostaBarrada && (
        <div className="barrada">
          <strong>
            Resposta da IA barrada
            {m.detalhe.violacoes?.length
              ? `: ${m.detalhe.violacoes.map((v) => REGRA_CURTA[v.regra as Regra] ?? v.regra).join(', ')}`
              : ''}
          </strong>
          <s>{m.detalhe.respostaBarrada}</s>
          {m.detalhe.violacoes?.[0] && (
            <div style={{ marginTop: 6, color: 'var(--suave)' }}>
              {EXPLICACAO[m.detalhe.violacoes[0].regra as Regra]}
            </div>
          )}
          <small>Não enviada · {formatarHora(m.criadoEm)}</small>
        </div>
      )}
      <div className={`bolha${saida ? ' saida' : ''}`}>
        {m.texto}
        <small>
          {autor} · {formatarHora(m.criadoEm)}
        </small>
      </div>
    </>
  )
}

interface PropsAcoes {
  d: Detalhe
  ocupado: boolean
  acao: string | undefined
  setAcao: (a: 'agendar' | 'perder' | 'orcamento' | undefined) => void
  mover: (para: Etapa) => void
  religarIa: () => void
}

const Acoes = ({ d, ocupado, acao, setAcao, mover, religarIa }: PropsAcoes) => {
  const { lead } = d
  const proxima = PROXIMAS[lead.etapa]
  const alternar = (a: 'agendar' | 'perder' | 'orcamento') => setAcao(acao === a ? undefined : a)
  const podeAgendar = lead.etapa === 'novo' || lead.etapa === 'em_atendimento'
  return (
    <div className="linha-acoes">
      {podeAgendar && (
        <button
          type="button"
          className="botao primario"
          disabled={ocupado}
          onClick={() => alternar('agendar')}
        >
          Marcar avaliação
        </button>
      )}
      {proxima === 'orcamento_enviado' ? (
        <button
          type="button"
          className="botao primario"
          disabled={ocupado}
          onClick={() => alternar('orcamento')}
        >
          Enviar orçamento
        </button>
      ) : (
        proxima && (
          <button
            type="button"
            className="botao primario"
            disabled={ocupado}
            onClick={() => mover(proxima)}
          >
            {proxima === 'em_atendimento'
              ? 'Reabrir'
              : `Marcar como ${NOME_ETAPA[proxima].toLowerCase()}`}
          </button>
        )
      )}
      {lead.iaPausada && !lead.descadastrado && (
        <button type="button" className="botao" disabled={ocupado} onClick={religarIa}>
          Devolver para a IA
        </button>
      )}
      {lead.etapa !== 'fechado' && lead.etapa !== 'perdido' && (
        <button
          type="button"
          className="botao"
          style={{ marginLeft: 'auto' }}
          disabled={ocupado}
          onClick={() => alternar('perder')}
        >
          Perdido…
        </button>
      )}
    </div>
  )
}

const Agendar = ({ ocupado, escolher }: { ocupado: boolean; escolher: (h: Horario) => void }) => {
  const { dados } = useDados(() => painel<Horario[]>('/horarios'))
  if (!dados) return <p className="vazio">Buscando horários…</p>
  if (dados.length === 0) return <p className="vazio">Sem horário livre nos próximos 14 dias.</p>
  return (
    <div className="linha-acoes">
      {dados.slice(0, 8).map((h) => (
        <button
          key={h.inicio}
          type="button"
          className="botao pequeno"
          disabled={ocupado}
          onClick={() => escolher(h)}
        >
          {h.texto}
        </button>
      ))}
    </div>
  )
}

const Orcamento = ({
  ocupado,
  enviar,
}: {
  ocupado: boolean
  enviar: (centavos: number) => void
}) => {
  const [valor, setValor] = useState('')
  const centavos = Math.round(Number(valor.replace(/\./g, '').replace(',', '.')) * 100)
  return (
    <form
      className="linha-acoes"
      onSubmit={(e) => {
        e.preventDefault()
        if (centavos > 0) enviar(centavos)
      }}
    >
      <input
        className="entrada"
        style={{ width: 180 }}
        inputMode="decimal"
        placeholder="Valor (R$)"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
      />
      <button type="submit" className="botao primario" disabled={ocupado || !(centavos > 0)}>
        Salvar orçamento
      </button>
    </form>
  )
}

const Responder = ({
  ocupado,
  enviar,
}: {
  ocupado: boolean
  enviar: (texto: string) => Promise<void>
}) => {
  const [texto, setTexto] = useState('')
  const submeter = async (e: FormEvent) => {
    e.preventDefault()
    if (!texto.trim()) return
    await enviar(texto.trim())
    setTexto('')
  }
  return (
    <form className="linha-acoes" onSubmit={submeter}>
      <input
        className="entrada"
        style={{ flex: 1 }}
        placeholder="Responder como equipe (a IA sai da conversa)"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <button type="submit" className="botao" disabled={ocupado || !texto.trim()}>
        Enviar
      </button>
    </form>
  )
}
