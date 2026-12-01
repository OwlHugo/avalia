import { type FormEvent, useEffect, useRef, useState } from 'react'
import { api, type Lead, type Mensagem, painel } from '../api.ts'
import { formatarHora } from '../util.ts'

const SUGESTOES = [
  'Oi, tenho interesse em lipo',
  'Pensava em fazer em janeiro',
  'Moro em Cuiabá',
  'Quanto custa a avaliação?',
  'Quero agendar',
  'Fica natural mesmo? Vai dar certo?',
  'Quanto custa a lipo?',
  'Operei faz 3 dias e estou com febre',
]

/** Número aleatório por sessão do navegador, para cada visita da demo virar um lead novo. */
const telefoneDaSessao = () => {
  const salvo = sessionStorage.getItem('avalia.simulador')
  if (salvo) return salvo
  const novo = `6599${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`
  sessionStorage.setItem('avalia.simulador', novo)
  return novo
}

export const Simulador = ({ mudou, abrir }: { mudou: () => void; abrir: (id: string) => void }) => {
  const [telefone] = useState(telefoneDaSessao)
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [leadId, setLeadId] = useState<string>()
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const fim = useRef<HTMLDivElement>(null)

  const atualizar = async () => {
    const leads = await painel<Lead[]>('/leads')
    const lead = leads.find((l) => l.telefone.endsWith(telefone))
    if (!lead) return
    setLeadId(lead.id)
    const d = await painel<{ mensagens: Mensagem[] }>(`/leads/${lead.id}`)
    setMensagens(d.mensagens)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega uma vez ao abrir
  useEffect(() => {
    void atualizar()
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega mensagem
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' })
  }, [mensagens.length])

  const enviar = async (t: string) => {
    if (!t.trim()) return
    setOcupado(true)
    setTexto('')
    // Otimista: a mensagem do paciente aparece na hora.
    setMensagens((m) => [
      ...m,
      {
        id: `local-${m.length}`,
        autor: 'paciente',
        texto: t,
        detalhe: null,
        criadoEm: new Date().toISOString(),
      },
    ])
    try {
      await api('/api/demo/whatsapp', {
        method: 'POST',
        body: { telefone, nome: `Visitante ${telefone.slice(-4)}`, texto: t },
      })
      await atualizar()
      mudou()
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <div className="cabeca">
        <div>
          <h1>Simulador de WhatsApp</h1>
          <p>
            Fale como paciente. A resposta passa pelas mesmas travas que em produção: a IA pode
            errar, o código barra.
          </p>
        </div>
        {leadId && (
          <button type="button" className="botao" onClick={() => abrir(leadId)}>
            Ver como a equipe vê
          </button>
        )}
      </div>
      <div className="duas simulador">
        <div className="celular">
          <header>
            Clínica Exemplo<small>conta comercial · responde na hora</small>
          </header>
          <div className="conversa">
            {mensagens.length === 0 && (
              <div className="vazio" style={{ textAlign: 'center' }}>
                Mande um oi para começar.
              </div>
            )}
            {mensagens.map((m) => (
              <div key={m.id} className={`bolha${m.autor === 'paciente' ? ' saida' : ''}`}>
                {m.texto}
                <small>{formatarHora(m.criadoEm)}</small>
              </div>
            ))}
            {ocupado && <div className="bolha">digitando…</div>}
            <div ref={fim} />
          </div>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              void enviar(texto)
            }}
          >
            <input
              className="entrada"
              placeholder="Mensagem"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
            <button type="submit" className="botao primario" disabled={ocupado || !texto.trim()}>
              ➤
            </button>
          </form>
        </div>
        <div className="bloco">
          <h3>Teste estas mensagens</h3>
          <p style={{ margin: 0, color: 'var(--suave)' }}>
            As três últimas mostram as travas: promessa de resultado, preço de cirurgia e urgência
            pós-operatória. Depois abra o lead em “Ver como a equipe vê” para ver o que foi barrado.
          </p>
          <div className="sugestoes">
            {SUGESTOES.map((s) => (
              <button
                key={s}
                type="button"
                className="botao pequeno"
                disabled={ocupado}
                onClick={() => enviar(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
