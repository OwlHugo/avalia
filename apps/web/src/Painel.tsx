import { CalendarDays, KanbanSquare, LogOut, MessageCircle, PenLine } from 'lucide-react'
import { useCallback, useState } from 'react'
import { type Lead, painel } from './api.ts'
import { Logo } from './marcacao.tsx'
import { Agenda } from './telas/Agenda.tsx'
import { Blog } from './telas/Blog.tsx'
import { Funil } from './telas/Funil.tsx'
import { GavetaLead } from './telas/GavetaLead.tsx'
import { Simulador } from './telas/Simulador.tsx'
import { useDados } from './util.ts'

type Tela = 'funil' | 'simulador' | 'agenda' | 'blog'

const TELAS: { id: Tela; nome: string; Icone: typeof KanbanSquare; grupo: string }[] = [
  { id: 'funil', nome: 'Funil', Icone: KanbanSquare, grupo: 'Atendimento' },
  { id: 'agenda', nome: 'Agenda', Icone: CalendarDays, grupo: 'Atendimento' },
  { id: 'simulador', nome: 'Simulador WhatsApp', Icone: MessageCircle, grupo: 'Testar e publicar' },
  { id: 'blog', nome: 'Blog', Icone: PenLine, grupo: 'Testar e publicar' },
]

const telaDaUrl = (): Tela => {
  const t = new URLSearchParams(location.search).get('tela')
  return TELAS.some((x) => x.id === t) ? (t as Tela) : 'funil'
}

export const Painel = ({ sair }: { sair: () => void }) => {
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
    history.replaceState(null, '', `/painel?tela=${t}`)
  }

  return (
    <div className="app">
      <nav className="lateral" aria-label="Menu do painel">
        <div className="lateral-dentro">
          <a className="marca" href="/" title="Voltar para a apresentação">
            <Logo />
            <div>
              Avalia
              <small>{clinica ? `${clinica.perfil.nome}, ${clinica.perfil.cidade}` : ' '}</small>
            </div>
          </a>
          {TELAS.map((t, i) => (
            <div key={t.id} style={{ display: 'contents' }}>
              {t.grupo !== TELAS[i - 1]?.grupo && <div className="grupo-nav">{t.grupo}</div>}
              <button
                type="button"
                className="nav"
                aria-current={tela === t.id ? 'page' : undefined}
                onClick={() => ir(t.id)}
              >
                <t.Icone size={16} className="icone" />
                {t.nome}
                {t.id === 'funil' && alertas > 0 && (
                  <span className="contador" title="Conversas esperando a equipe">
                    {alertas}
                  </span>
                )}
              </button>
            </div>
          ))}
          <div className="rodape-lateral">
            <span className="iniciais">RE</span>
            <span className="quem">
              Recepção
              <small>demonstração</small>
            </span>
            <button
              type="button"
              className="nav"
              style={{ width: 'auto', padding: 6 }}
              onClick={sair}
              aria-label="Sair do painel"
              title="Sair"
            >
              <LogOut size={16} />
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
