import { type FormEvent, useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ErroApi, type Lead, painel, token } from './api.ts'
import { Agenda } from './telas/Agenda.tsx'
import { Blog } from './telas/Blog.tsx'
import { Funil } from './telas/Funil.tsx'
import { GavetaLead } from './telas/GavetaLead.tsx'
import { Simulador } from './telas/Simulador.tsx'
import { useDados } from './util.ts'
import './estilo.css'

type Tela = 'funil' | 'simulador' | 'agenda' | 'blog'

const TELAS: { id: Tela; nome: string }[] = [
  { id: 'funil', nome: 'Funil' },
  { id: 'simulador', nome: 'Simulador WhatsApp' },
  { id: 'agenda', nome: 'Agenda' },
  { id: 'blog', nome: 'Blog' },
]

const telaDaUrl = (): Tela => {
  const t = new URLSearchParams(location.search).get('tela')
  return TELAS.some((x) => x.id === t) ? (t as Tela) : 'funil'
}

const Painel = ({ sair }: { sair: () => void }) => {
  const [tela, setTela] = useState<Tela>(telaDaUrl)
  const [leadAberto, setLeadAberto] = useState<string | undefined>(
    new URLSearchParams(location.search).get('lead') ?? undefined,
  )
  const [versao, setVersao] = useState(0)
  const mudou = useCallback(() => setVersao((v) => v + 1), [])
  const { dados: clinica } = useDados(() =>
    painel<{ perfil: { nome: string; cidade: string }; slug: string }>('/clinica'),
  )
  const { dados: leads } = useDados(() => painel<Lead[]>('/leads'), versao)
  const alertas = leads?.filter((l) => l.alerta).length ?? 0

  const ir = (t: Tela) => {
    setTela(t)
    history.replaceState(null, '', `?tela=${t}`)
  }

  return (
    <div className="app">
      <nav className="lateral">
        <div className="lateral-dentro">
          <div className="marca">
            <div className="logo" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 32 32">
                <title>Avalia</title>
                <path
                  d="M7 24 16 7l9 17"
                  stroke="white"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              Avalia
              <small>
                {clinica ? (
                  <>
                    {clinica.perfil.nome}
                    <br />
                    {clinica.perfil.cidade}
                  </>
                ) : (
                  ' '
                )}
              </small>
            </div>
          </div>
          {TELAS.map((t) => (
            <button
              key={t.id}
              type="button"
              className="nav"
              aria-current={tela === t.id ? 'page' : undefined}
              onClick={() => ir(t.id)}
            >
              {t.nome}
              {t.id === 'funil' && alertas > 0 && (
                <span className="contador" title="Leads esperando a equipe">
                  {alertas}
                </span>
              )}
            </button>
          ))}
          <div className="rodape-lateral">
            <button type="button" className="nav" style={{ padding: 0 }} onClick={sair}>
              Sair
            </button>
          </div>
        </div>
      </nav>
      <main className="conteudo">
        {tela === 'funil' && <Funil abrir={setLeadAberto} versao={versao} />}
        {tela === 'simulador' && <Simulador mudou={mudou} abrir={setLeadAberto} />}
        {tela === 'agenda' && <Agenda abrir={setLeadAberto} versao={versao} mudou={mudou} />}
        {tela === 'blog' && clinica && <Blog slugClinica={clinica.slug} />}
      </main>
      {leadAberto && (
        <GavetaLead id={leadAberto} fechar={() => setLeadAberto(undefined)} mudou={mudou} />
      )}
    </div>
  )
}

const Entrar = ({ entrou }: { entrou: () => void }) => {
  const [valor, setValor] = useState('demo-avalia')
  const [erro, setErro] = useState<string>()
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    token.gravar(valor.trim())
    try {
      await painel('/clinica')
      entrou()
    } catch (err) {
      token.apagar()
      setErro(
        err instanceof ErroApi && err.status === 401 ? 'Token não reconhecido.' : 'API fora do ar.',
      )
    }
  }
  return (
    <div className="entrar">
      <form className="bloco" onSubmit={enviar}>
        <h2>Avalia</h2>
        <p style={{ margin: 0, color: 'var(--suave)' }}>
          Painel da clínica. Na demo, o token já vem preenchido.
        </p>
        <label className="campo">
          <span>Token da clínica</span>
          <input className="entrada" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        {erro && <p className="erro">{erro}</p>}
        <button type="submit" className="botao primario">
          Entrar
        </button>
      </form>
    </div>
  )
}

const Raiz = () => {
  const [logado, setLogado] = useState(Boolean(token.ler()))
  return logado ? (
    <Painel
      sair={() => {
        token.apagar()
        setLogado(false)
      }}
    />
  ) : (
    <Entrar entrou={() => setLogado(true)} />
  )
}

const raiz = document.getElementById('raiz')
if (raiz) createRoot(raiz).render(<Raiz />)
