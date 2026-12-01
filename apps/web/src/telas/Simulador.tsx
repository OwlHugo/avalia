import { REGRAS, type Regra } from '@avalia/dominio'
import {
  ArrowRight,
  BadgeCheck,
  BatteryFull,
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  MessageCircle,
  Mic,
  Paperclip,
  Phone,
  RotateCcw,
  SendHorizontal,
  ShieldAlert,
  Signal,
  Smile,
  UserRound,
  Video,
  Wifi,
  X,
} from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { api, type Lead, type Mensagem, painel } from '../api.ts'
import { Logo, Marcacao } from '../marcacao.tsx'
import { ALERTA, REGRA_CURTA } from '../textos.ts'
import { formatarHora } from '../util.ts'

const CONVERSA = [
  'Oi, tenho interesse em lipo',
  'Pensava em fazer em janeiro',
  'Moro em Cuiabá',
  'Quanto custa a avaliação?',
  'Quero agendar',
]
const TRAVAS: { texto: string; trava: string }[] = [
  { texto: 'Fica natural mesmo? Vai dar certo?', trava: 'promessa de resultado' },
  { texto: 'Quanto custa a lipo?', trava: 'preço de cirurgia' },
  { texto: 'Operei faz 3 dias e estou com febre', trava: 'urgência' },
]

const CHAVE = 'avalia.simulador'
/** Número aleatório por sessão do navegador: cada visita (ou "recomeçar") vira um lead novo. */
const novoTelefone = () => {
  const novo = `6599${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`
  sessionStorage.setItem(CHAVE, novo)
  return novo
}
const telefoneDaSessao = () => sessionStorage.getItem(CHAVE) ?? novoTelefone()

interface Props {
  readonly mudou: () => void
  readonly abrir: (id: string) => void
}

export const Simulador = ({ mudou, abrir }: Props) => {
  const [telefone, setTelefone] = useState(telefoneDaSessao)
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [lead, setLead] = useState<Lead>()
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const fim = useRef<HTMLDivElement>(null)

  const atualizar = async (tel = telefone) => {
    const leads = await painel<Lead[]>('/leads')
    const achado = leads.find((l) => l.telefone.endsWith(tel))
    setLead(achado)
    if (!achado) return setMensagens([])
    const d = await painel<{ mensagens: Mensagem[] }>(`/leads/${achado.id}`)
    setMensagens(d.mensagens)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: carrega uma vez ao abrir
  useEffect(() => {
    void atualizar()
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega mensagem
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' })
  }, [mensagens.length, ocupado])

  const enviar = async (t: string) => {
    if (!t.trim() || ocupado) return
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

  const recomecar = () => {
    setTelefone(novoTelefone())
    setMensagens([])
    setLead(undefined)
  }

  const enviadas = new Set(mensagens.filter((m) => m.autor === 'paciente').map((m) => m.texto))
  const ultimaIa = [...mensagens].reverse().find((m) => m.autor === 'ia')
  const ultimaPaciente = [...mensagens].reverse().find((m) => m.autor === 'paciente')
  const pausada = Boolean(lead?.iaPausada)

  return (
    <>
      <div className="cabeca">
        <div>
          <h1>Simulador de WhatsApp</h1>
          <p>
            Escreva como paciente. Cada resposta passa pelas mesmas travas de produção antes de
            sair, e o bastidor ao lado mostra o que o sistema decidiu.
          </p>
        </div>
        <div className="ferramentas">
          <button type="button" className="botao" onClick={recomecar}>
            <RotateCcw size={15} className="icone" /> Recomeçar conversa
          </button>
          {lead && (
            <button type="button" className="botao" onClick={() => abrir(lead.id)}>
              Ver como a equipe vê <ArrowRight size={15} className="icone" />
            </button>
          )}
        </div>
      </div>
      <div className="duas simulador">
        <div className="celular">
          <div className="tela-cel">
            <div className="barra-status" aria-hidden="true">
              <span>9:41</span>
              <span className="ilha" />
              <span className="sinais">
                <Signal size={13} />
                <Wifi size={13} />
                <BatteryFull size={15} />
              </span>
            </div>
            <header>
              <ChevronLeft size={22} className="icone" aria-hidden="true" />
              <span className="avatar">
                <Logo tamanho={24} />
              </span>
              <div>
                <b>
                  Clínica Exemplo{' '}
                  <BadgeCheck
                    size={15}
                    fill="#25d366"
                    color="#075e54"
                    aria-label="conta comercial"
                  />
                </b>
                <small>{ocupado ? 'digitando…' : 'conta comercial'}</small>
              </div>
              <span className="acoes-cel" aria-hidden="true">
                <Video size={19} />
                <Phone size={17} />
              </span>
            </header>
            <div className="conversa">
              <span className="data-chip">Hoje</span>
              <span className="aviso-cel">
                Esta empresa usa um serviço seguro da Meta para gerenciar a conversa.
              </span>
              {mensagens.length === 0 && (
                <div className="bolha inicial">
                  Mande um oi, ou toque numa das mensagens ao lado.
                </div>
              )}
              {mensagens.map((m) => (
                <BolhaCel key={m.id} m={m} />
              ))}
              {ocupado && (
                <div className="bolha digitando" role="status" aria-label="digitando">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <div ref={fim} />
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                void enviar(texto)
              }}
            >
              <span className="campo-cel">
                <Smile size={20} className="icone" aria-hidden="true" />
                <input
                  className="entrada"
                  placeholder="Mensagem"
                  aria-label="Mensagem como paciente"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                />
                <Paperclip size={18} className="icone" aria-hidden="true" />
                {!texto && <Camera size={18} className="icone" aria-hidden="true" />}
              </span>
              <button type="submit" className="enviar" disabled={ocupado} aria-label="Enviar">
                {texto.trim() ? <SendHorizontal size={18} /> : <Mic size={19} />}
              </button>
            </form>
          </div>
        </div>
        <div className="lado-sim">
          <Bastidor paciente={ultimaPaciente} ia={ultimaIa} esperando={ocupado} />
          <section className="bloco roteiro" aria-label="Mensagens prontas">
            <h3>
              <MessageCircle size={15} className="icone" /> Conversa normal
            </h3>
            <div className="opcoes">
              {CONVERSA.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="pergunta"
                  data-usada={enviadas.has(s)}
                  disabled={ocupado || pausada}
                  onClick={() => enviar(s)}
                >
                  {enviadas.has(s) && <Check size={14} className="icone" />}
                  {s}
                </button>
              ))}
            </div>
            <h3>
              <ShieldAlert size={15} className="icone" /> Perguntas que acionam a trava
            </h3>
            <div className="opcoes">
              {TRAVAS.map((s) => (
                <button
                  key={s.texto}
                  type="button"
                  className="pergunta trava"
                  data-usada={enviadas.has(s.texto)}
                  disabled={ocupado || pausada}
                  onClick={() => enviar(s.texto)}
                >
                  {enviadas.has(s.texto) && <Check size={14} className="icone" />}
                  {s.texto} <small>{s.trava}</small>
                </button>
              ))}
            </div>
            {pausada && (
              <div className="aviso" style={{ margin: '4px 0 0' }}>
                A IA passou esta conversa para a equipe e não responde mais sozinha.
                <div>
                  <button type="button" className="botao pequeno" onClick={recomecar}>
                    <RotateCcw size={14} className="icone" /> Recomeçar e testar outra trava
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

const BolhaCel = ({ m }: { m: Mensagem }) => {
  const saida = m.autor === 'paciente'
  return (
    <>
      {m.detalhe?.respostaBarrada && (
        <Marcacao
          rascunho={m.detalhe.respostaBarrada}
          regras={(m.detalhe.violacoes ?? []).map((v) => v.regra)}
          motivo={ALERTA[m.detalhe.transferencia ?? '']}
          lado="esquerda"
        />
      )}
      <div className={`bolha${saida ? ' saida' : ''}`}>
        {m.texto}
        <small>
          <time>{formatarHora(m.criadoEm)}</time>
          {saida && <CheckCheck size={14} color="#53bdeb" aria-label="lida" />}
        </small>
      </div>
    </>
  )
}

/** Passo 3 do bastidor: as cinco regras, marcando a que o rascunho feriu. */
const Conferencia = ({ ia }: { ia: Mensagem }) => {
  const barrada = ia.detalhe?.respostaBarrada
  const falhas = new Set((ia.detalhe?.violacoes ?? []).map((v) => v.regra))
  const outro = barrada && falhas.size === 0
  return (
    <li>
      <span className={`marco ${barrada ? 'barrou' : 'passou'}`}>
        {barrada ? <X size={12} /> : <Check size={12} />}
      </span>
      <div>
        <b>{barrada ? 'O código barrou o rascunho' : 'O código conferiu e liberou'}</b>
        <div className="regras-lista">
          {REGRAS.filter((r) => falhas.has(r)).map((r) => (
            <span key={r} className="falhou">
              <X size={11} /> {REGRA_CURTA[r as Regra]}
            </span>
          ))}
          <span
            title={REGRAS.filter((r) => !falhas.has(r))
              .map((r) => REGRA_CURTA[r as Regra])
              .join(', ')}
          >
            <Check size={11} />{' '}
            {falhas.size === 0
              ? 'as 5 regras passaram'
              : `as outras ${REGRAS.length - falhas.size} passaram`}
          </span>
          {outro && (
            <span className="falhou">
              <X size={11} /> {ALERTA[ia.detalhe?.transferencia ?? ''] ?? 'fora do permitido'}
            </span>
          )}
        </div>
      </div>
    </li>
  )
}

/** Passo 4 do bastidor: saiu para a paciente ou foi para a equipe. */
const Saida = ({ ia }: { ia: Mensagem }) => {
  const motivo = ia.detalhe?.transferencia
  if (!motivo) {
    return (
      <li>
        <span className="marco passou">
          <SendHorizontal size={11} />
        </span>
        <div>
          <b>Enviado para a paciente</b>
          <p>Saiu como escrito, e a qualificação do lead foi atualizada.</p>
        </div>
      </li>
    )
  }
  return (
    <li>
      <span className="marco equipe">
        <UserRound size={12} />
      </span>
      <div>
        <b>Passou para a equipe</b>
        <p className="motivo">Motivo: {ALERTA[motivo] ?? motivo}.</p>
        <p>
          A paciente recebe uma resposta segura, a IA para de responder e o lead sobe para o topo do
          funil.
        </p>
      </div>
    </li>
  )
}

/** O que aconteceu por trás da última resposta, em ordem: mensagem, rascunho, conferência, saída. */
const Bastidor = ({
  paciente,
  ia,
  esperando,
}: {
  paciente: Mensagem | undefined
  ia: Mensagem | undefined
  esperando: boolean
}) => {
  if (!paciente) {
    return (
      <section className="bloco bastidor" aria-label="Bastidor">
        <h3>Bastidor</h3>
        <p style={{ margin: 0 }}>
          Mande uma mensagem e aqui aparece, passo a passo, o que a IA quis responder e o que o
          código deixou sair.
        </p>
      </section>
    )
  }
  const resposta =
    ia !== undefined && !esperando && new Date(ia.criadoEm) >= new Date(paciente.criadoEm)
      ? ia
      : undefined
  return (
    <section className="bloco bastidor" aria-label="Bastidor" aria-live="polite">
      <h3>Bastidor da última resposta</h3>
      <ol>
        <li>
          <span className="marco">
            <UserRound size={12} />
          </span>
          <div>
            <b>Paciente escreveu</b>
            <p>“{paciente.texto}”</p>
          </div>
        </li>
        <li>
          <span className="marco">
            <MessageCircle size={12} />
          </span>
          <div>
            <b>{resposta ? 'A IA escreveu um rascunho' : 'A IA está escrevendo…'}</b>
            {resposta && <p>“{resposta.detalhe?.respostaBarrada ?? resposta.texto}”</p>}
          </div>
        </li>
        {resposta && <Conferencia ia={resposta} />}
        {resposta && <Saida ia={resposta} />}
      </ol>
    </section>
  )
}
