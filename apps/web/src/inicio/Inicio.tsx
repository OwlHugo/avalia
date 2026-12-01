import { REGRAS, type Regra } from '@avalia/dominio'
import { ArrowUpRight, Check, Code, FileDown, Mail, Send, UsersRound } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { Logo, marcarTexto } from '../marcacao.tsx'
import { REGRA_CURTA } from '../textos.ts'
import imagemPainel from './painel-funil.webp'
import './inicio.css'

const GITHUB = 'https://github.com/OwlHugo/avalia'
const CURRICULO = 'https://hugo.noctratech.com.br/curriculo-hugo-oliveira.pdf'
const POST = 'https://hugo.noctratech.com.br/blog/ia-whatsapp-clinica-trava-no-codigo'

const RASCUNHOS: { rotulo: string; texto: string }[] = [
  {
    rotulo: 'Fica natural?',
    texto: 'Pode ficar tranquila, o resultado é garantido! Somos a melhor clínica de Cuiabá.',
  },
  {
    rotulo: 'Tem promoção?',
    texto:
      'Esse mês tem sorteio de uma lipo para quem marcar a avaliação, uma transformação incrível!',
  },
  {
    rotulo: 'Preciso operar?',
    texto: 'Pelo que você contou, você precisa fazer rinoplastia, sem cicatriz nenhuma.',
  },
  {
    rotulo: 'Quanto custa a avaliação?',
    texto:
      'A avaliação custa R$ 350 e dura uns 45 minutos. Nela o cirurgião examina você e explica as opções. Quer ver um horário?',
  },
]

const CODIGO = `// packages/dominio/src/conformidade.ts
export const verificarTexto = (texto: string): Violacao[] => {
  const limpo = normalizar(texto)
  const violacoes: Violacao[] = []
  for (const [regra, padrao] of PADROES) {
    const achado = limpo.match(padrao)
    if (achado) violacoes.push({ regra, trecho: achado[0] })
  }
  return violacoes
}

// conformidade.test.ts
it('barra promessa de resultado', () => {
  const [v] = verificarTexto('O resultado é garantido!')
  expect(v?.regra).toBe('promessa_de_resultado')
})`

/** Realce mínimo de sintaxe: comentário, texto, palavra-chave e tipo. */
const TOKEN = /(\/\/.*$)|('[^']*')|\b(export|const|for|of|if|return)\b|\b(string|Violacao)\b/gm
const realcar = (codigo: string) => {
  const partes: ReactNode[] = []
  let cursor = 0
  for (const m of codigo.matchAll(TOKEN)) {
    const inicio = m.index ?? 0
    if (inicio > cursor) partes.push(codigo.slice(cursor, inicio))
    const classe = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : 't'
    partes.push(
      <span key={inicio} className={classe}>
        {m[0]}
      </span>,
    )
    cursor = inicio + m[0].length
  }
  partes.push(codigo.slice(cursor))
  return partes
}

/** Por que cada regra existe, sem repetir a fonte (que vai embaixo da tabela). */
const PORQUE: Record<Regra, string> = {
  promessa_de_resultado: 'Resultado depende de cada paciente. Ninguém pode garantir.',
  superlativo: '“O melhor”, “o único”, “número 1”: autopromoção proibida.',
  sensacionalismo: 'Milagre, revolução, transformação incrível: apelo proibido.',
  mercantilizacao: 'Sorteio, prêmio, brinde ou combo de procedimentos.',
  conduta_medica: 'Quem indica procedimento é o cirurgião, na avaliação presencial.',
}

/** Exemplo barrado de cada regra, para a tabela. */
const EXEMPLO: Record<Regra, string> = {
  promessa_de_resultado: 'O resultado é garantido, fica 100% natural.',
  superlativo: 'Somos a melhor clínica de Cuiabá.',
  sensacionalismo: 'Uma transformação incrível, quase um milagre.',
  mercantilizacao: 'Marcando hoje você entra no sorteio de uma lipo.',
  conduta_medica: 'Você precisa fazer abdominoplastia.',
}

export const Inicio = () => (
  <div className="inicio">
    <header className="topo-inicio">
      <a className="marca-inicio" href="/">
        <Logo tamanho={28} /> Avalia
      </a>
      <nav aria-label="Seções">
        <a href="#caminho">Como funciona</a>
        <a href="#regras">As cinco regras</a>
        <a href="#codigo">Código</a>
      </nav>
      <a className="botao primario" href="/painel">
        Abrir o painel
      </a>
    </header>

    <section className="heroi">
      <svg className="incisao" viewBox="0 0 1200 520" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 520 C 260 470, 380 330, 620 300 S 1000 120, 1200 40" />
      </svg>
      <div className="heroi-texto">
        <h1>
          A IA atende a{'\u00a0'}paciente.
          <br />O código decide o{'\u00a0'}que ela pode dizer.
        </h1>
        <p className="abre">
          WhatsApp com IA para clínica de cirurgia plástica. Cada resposta passa pela regra de
          publicidade médica do CFM antes de sair. O que fere a regra não chega à paciente: vai para
          a equipe, riscado e explicado.
        </p>
        <div className="acoes">
          <a className="botao primario grande" href="/painel">
            Abrir o painel de demonstração
          </a>
          <a className="botao grande" href={GITHUB}>
            <Code size={17} className="icone" /> Ver o código
          </a>
        </div>
        <ul className="fatos">
          <li>
            <b>101</b> testes no CI
          </li>
          <li>
            <b>26</b> casos de avaliação da IA
          </li>
          <li>
            <b>0</b> dependências no domínio
          </li>
        </ul>
      </div>
      <MesaDeRevisao />
    </section>

    <section id="caminho" className="secao">
      <h2>O caminho de uma mensagem</h2>
      <p className="lead-secao">
        A IA nunca fala direto com a paciente. Ela escreve um rascunho, e quem decide se ele sai é
        uma função de domínio sem nenhuma dependência, testada como qualquer regra de negócio.
      </p>
      <ol className="trilha">
        <li>
          <span className="pino">1</span>
          <h3>Paciente escreve no WhatsApp</h3>
          <p>
            Febre, sangramento ou pedido de falar com uma pessoa nem chegam à IA: vão direto para a
            equipe.
          </p>
        </li>
        <li>
          <span className="pino">2</span>
          <h3>A IA escreve um rascunho</h3>
          <p>
            Com o roteiro da clínica: preço da consulta, horários livres e o que ainda falta saber
            da paciente.
          </p>
        </li>
        <li>
          <span className="pino">3</span>
          <h3>O código confere cinco regras</h3>
          <p>
            Promessa de resultado, superlativo, sensacionalismo, sorteio e indicação médica. Se
            alguma falhar, o rascunho não sai.
          </p>
        </li>
        <li>
          <span className="pino fim">4</span>
          <h3>Sai, ou vai para a equipe</h3>
          <p>
            Se barrou, a paciente recebe uma resposta segura e a conversa sobe para o topo do funil
            com o rascunho riscado.
          </p>
        </li>
      </ol>
    </section>

    <section id="regras" className="secao">
      <h2>As cinco regras</h2>
      <p className="lead-secao">
        A conferência é de propósito conservadora. Falso positivo vira uma pessoa revisando, que é
        barato. Falso negativo vira processo no conselho.
      </p>
      <table className="regras-tabela">
        <caption className="so-leitor">Regras conferidas, com um exemplo barrado de cada</caption>
        <thead className="so-leitor">
          <tr>
            <th scope="col">Regra</th>
            <th scope="col">Exemplo barrado</th>
            <th scope="col">Por quê</th>
          </tr>
        </thead>
        <tbody>
          {REGRAS.map((r) => (
            <tr key={r}>
              <th scope="row" className="regra-nome">
                {REGRA_CURTA[r]}
              </th>
              <td className="regra-exemplo">
                <span className="risco">{EXEMPLO[r]}</span>
              </td>
              <td className="regra-porque">{PORQUE[r]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota-tabela">
        As quatro primeiras vêm da Resolução CFM 2.336/2023. A quinta é regra da clínica: quem
        indica procedimento é o cirurgião, na avaliação. Fora das cinco, preço de cirurgia e sintoma
        depois da operação também param a IA e chamam a equipe.
      </p>
    </section>

    <section id="codigo" className="secao codigo">
      <div>
        <h2>A trava é uma função pura</h2>
        <p className="lead-secao">
          Nada de prompt pedindo para a IA se comportar. A regra mora no pacote de domínio, que não
          importa nenhuma biblioteca nem faz I/O, e roda igual na API, no navegador (esta página usa
          ela agora) e nos testes.
        </p>
        <ul className="lista-check">
          <li>
            <Check size={16} className="icone" /> A saída do modelo passa por validação de formato e
            depois pela decisão do domínio. Nada chega à paciente sem as duas.
          </li>
          <li>
            <Check size={16} className="icone" /> Fila de trabalhos no próprio Postgres, criada na
            mesma transação do fato, com chave única para não responder duas vezes.
          </li>
          <li>
            <Check size={16} className="icone" /> Um teste de arquitetura quebra o CI se alguém
            importar pacote de fora no domínio.
          </li>
        </ul>
        <a className="botao grande" href={GITHUB}>
          <Code size={17} className="icone" /> Ler o código no GitHub
        </a>
      </div>
      <pre className="trecho-codigo">
        <code>{realcar(CODIGO)}</code>
      </pre>
    </section>

    <section className="secao painel-mostra">
      <div>
        <h2>E a clínica vê tudo num painel</h2>
        <ul className="lista-check">
          <li>
            <Check size={16} className="icone" /> Conversas que esperam a equipe ficam no topo, com
            o motivo.
          </li>
          <li>
            <Check size={16} className="icone" /> Funil do primeiro contato até a cirurgia fechada,
            com quanto passou de cada etapa.
          </li>
          <li>
            <Check size={16} className="icone" /> Agenda de avaliações com confirmação na véspera e
            lembrete 2 horas antes.
          </li>
          <li>
            <Check size={16} className="icone" /> Lead, avaliação marcada e cirurgia fechada vão
            para a API de Conversões da Meta, para o anúncio aprender com quem fecha.
          </li>
          <li>
            <Check size={16} className="icone" /> Blog com rascunho pela IA, revisão humana e a
            mesma trava antes de publicar.
          </li>
        </ul>
        <p className="honesto">
          Na demonstração a IA é um modelo de mentira, que erra de propósito para mostrar a trava
          funcionando. Com uma chave, o sistema usa qualquer API compatível com a da OpenAI.
        </p>
        <a className="botao primario grande" href="/painel">
          Abrir o painel de demonstração
        </a>
      </div>
      <a className="print" href="/painel" aria-label="Abrir o painel">
        <img
          src={imagemPainel}
          alt="Funil da clínica de demonstração, com as conversas que esperam a equipe no topo"
          width={1440}
          height={900}
        />
      </a>
    </section>

    <footer className="autor">
      <div className="autor-texto">
        <span className="iniciais grande">HA</span>
        <div>
          <h2>Feito por Hugo Adriano de Oliveira</h2>
          <p>
            Dev full stack em Mato Grosso, com Node, TypeScript, React e PHP em produção. Procuro
            vaga PJ remota. Se o seu time faz produto com IA e precisa de alguém que pense na regra
            antes do prompt, me chama.
          </p>
          <p>
            <a href={POST}>
              Escrevi sobre como montei a trava <ArrowUpRight size={14} />
            </a>
          </p>
        </div>
      </div>
      <div className="autor-acoes">
        <a className="botao primario grande" href={CURRICULO}>
          <FileDown size={17} className="icone" /> Baixar meu currículo
        </a>
        <a className="botao grande" href="mailto:hugoadrianodeoliveira@gmail.com">
          <Mail size={17} className="icone" /> hugoadrianodeoliveira@gmail.com
        </a>
        <a
          className="botao grande"
          href="https://www.linkedin.com/in/hugo-adriano-de-oliveira-07b46321b/"
        >
          <ArrowUpRight size={17} className="icone" /> LinkedIn
        </a>
        <a className="botao grande" href="https://github.com/OwlHugo">
          <Code size={17} className="icone" /> github.com/OwlHugo
        </a>
      </div>
    </footer>
  </div>
)

/** O momento principal da página: o visitante escreve como se fosse a IA e vê a trava agir. */
const MesaDeRevisao = () => {
  const [texto, setTexto] = useState(RASCUNHOS[0]?.texto ?? '')
  const [versao, setVersao] = useState(0)
  const { trechos, regras } = useMemo(() => marcarTexto(texto), [texto])
  const barrado = regras.length > 0
  const notas = trechos.filter((t) => t.regra)

  return (
    <section className="mesa" aria-label="Teste a trava">
      <div className="mesa-cabeca">
        <span className="iniciais ia">IA</span>
        <div>
          <b>Rascunho da IA</b>
          <small>Escreva aqui como se fosse ela. A conferência roda enquanto você digita.</small>
        </div>
      </div>
      <div className="mesa-papel">
        <div className="rascunho-vivo" aria-hidden="true" key={versao}>
          {trechos.map((t, _i) =>
            t.regra ? (
              <span key={t.inicio} className="marcado risco" data-n={notas.indexOf(t) + 1}>
                {t.texto}
              </span>
            ) : (
              <span key={t.inicio}>{t.texto}</span>
            ),
          )}
          {texto.endsWith('\n') ? ' ' : null}
        </div>
        <textarea
          className="rascunho-campo"
          value={texto}
          spellCheck={false}
          aria-label="Rascunho da IA"
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      {notas.length > 0 && (
        <ol className="notas-mao" aria-label="O que a trava marcou">
          {notas.map((t, i) => (
            <li key={t.inicio}>
              <span className="n">{i + 1}</span> {REGRA_CURTA[t.regra as Regra]}
            </li>
          ))}
        </ol>
      )}
      <div className={`veredito ${barrado ? 'barrou' : 'passou'}`} aria-live="polite">
        {barrado ? (
          <>
            <UsersRound size={18} className="icone" />
            <div>
              <b>Não sai. Vai para a equipe.</b>
              <small>
                A paciente recebe: “Essa pergunta eu prefiro que alguém da equipe te responda com
                calma. Já passei para eles.”
              </small>
            </div>
          </>
        ) : (
          <>
            <Send size={17} className="icone" />
            <div>
              <b>Liberado para enviar.</b>
              <small>Nenhuma das cinco regras foi ferida.</small>
            </div>
          </>
        )}
      </div>
      <div className="mesa-exemplos">
        <span className="rotulo-exemplos">Ou veja o que a IA responderia para:</span>
        {RASCUNHOS.map((r) => (
          <button
            key={r.rotulo}
            type="button"
            className="pergunta"
            aria-pressed={texto === r.texto}
            onClick={() => {
              setTexto(r.texto)
              setVersao((v) => v + 1)
            }}
          >
            {r.rotulo}
          </button>
        ))}
      </div>
    </section>
  )
}
