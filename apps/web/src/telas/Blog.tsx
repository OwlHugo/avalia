import { conferirPublicacao, minutosDeLeitura, type Regra, verificarTexto } from '@avalia/dominio'
import { type FormEvent, useState } from 'react'
import { ErroApi, type Post, painel } from '../api.ts'
import { REGRA_CURTA } from '../textos.ts'
import { useDados } from '../util.ts'

const NOME_ESTADO: Record<Post['estado'], string> = {
  rascunho: 'Rascunho',
  em_revisao: 'Em revisão',
  publicado: 'Publicado',
}

export const Blog = ({ slugClinica }: { slugClinica: string }) => {
  const { dados: posts, recarregar } = useDados(() => painel<Post[]>('/posts'))
  const [abertoId, setAbertoId] = useState<string>()
  const aberto = posts?.find((p) => p.id === abertoId) ?? posts?.[0]

  return (
    <>
      <div className="cabeca">
        <div>
          <h1>Blog</h1>
          <p>
            A IA escreve o rascunho, a equipe revisa e o médico responsável assina. Nada sai com
            promessa de resultado.
          </p>
        </div>
        <a className="botao" href={`/blog/${slugClinica}`} target="_blank" rel="noreferrer">
          Ver blog público ↗
        </a>
      </div>
      <div className="duas">
        <div style={{ display: 'grid', gap: 16 }}>
          <NovaPauta
            criado={async (p) => {
              await recarregar()
              setAbertoId(p.id)
            }}
          />
          <div className="lista-posts">
            {posts?.map((p) => (
              <button
                key={p.id}
                type="button"
                className="cartao"
                aria-current={p.id === aberto?.id}
                onClick={() => setAbertoId(p.id)}
              >
                <div className="nome">{p.titulo}</div>
                <div className="chips">
                  <span className={`estado ${p.estado}`}>{NOME_ESTADO[p.estado]}</span>
                  {p.geradoPorIa && <span className="chip">rascunho da IA</span>}
                </div>
              </button>
            ))}
          </div>
        </div>
        {aberto && (
          <Editor
            key={aberto.id + aberto.estado}
            post={aberto}
            slugClinica={slugClinica}
            mudou={recarregar}
          />
        )}
      </div>
    </>
  )
}

const NovaPauta = ({ criado }: { criado: (p: Post) => Promise<void> }) => {
  const [tema, setTema] = useState('')
  const [publico, setPublico] = useState('mulheres de 25 a 50 anos')
  const [chaves, setChaves] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    try {
      const p = await painel<Post>('/posts/rascunho', {
        method: 'POST',
        body: {
          tema,
          publico,
          palavrasChave: chaves
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean),
        },
      })
      setTema('')
      await criado(p)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <form className="bloco" onSubmit={enviar}>
      <h3>Novo post com IA</h3>
      <label className="campo">
        <span>Tema</span>
        <input
          className="entrada"
          required
          minLength={3}
          placeholder="ex.: recuperação da lipo"
          value={tema}
          onChange={(e) => setTema(e.target.value)}
        />
      </label>
      <label className="campo">
        <span>Para quem</span>
        <input className="entrada" value={publico} onChange={(e) => setPublico(e.target.value)} />
      </label>
      <label className="campo">
        <span>Palavras-chave (separadas por vírgula)</span>
        <input
          className="entrada"
          placeholder="lipo, pós-operatório"
          value={chaves}
          onChange={(e) => setChaves(e.target.value)}
        />
      </label>
      <button type="submit" className="botao primario" disabled={ocupado || tema.trim().length < 3}>
        {ocupado ? 'Escrevendo…' : 'Gerar rascunho'}
      </button>
    </form>
  )
}

const Editor = ({
  post,
  slugClinica,
  mudou,
}: {
  post: Post
  slugClinica: string
  mudou: () => Promise<void>
}) => {
  const [titulo, setTitulo] = useState(post.titulo)
  const [resumo, setResumo] = useState(post.resumo)
  const [corpo, setCorpo] = useState(post.corpo)
  const [revisor, setRevisor] = useState('')
  const [medico, setMedico] = useState({ nome: 'Dra. Ana Souza', crm: 'MT 00000', rqe: '0000' })
  const [retorno, setRetorno] = useState<{
    ok?: string
    erro?: string
    pendencias?: readonly string[]
  }>({})
  const [ocupado, setOcupado] = useState(false)

  const publicado = post.estado === 'publicado'
  const alterado = titulo !== post.titulo || resumo !== post.resumo || corpo !== post.corpo
  // Mesma conferência da API, rodando no navegador enquanto a pessoa digita.
  const violacoes = verificarTexto(`${titulo}\n${resumo}\n${corpo}`)
  const previa = conferirPublicacao({
    titulo,
    resumo,
    corpo,
    estado: alterado ? 'rascunho' : post.estado,
    responsavel: medico,
    ...(post.revisadoPor && !alterado ? { revisadoPor: post.revisadoPor } : {}),
  })

  const rodar = async (f: () => Promise<unknown>, ok: string) => {
    setOcupado(true)
    setRetorno({})
    try {
      await f()
      setRetorno({ ok })
      await mudou()
    } catch (e) {
      setRetorno(
        e instanceof ErroApi
          ? { erro: e.message, pendencias: e.pendencias }
          : { erro: 'Algo deu errado.' },
      )
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="bloco">
      <div className="linha-acoes" style={{ justifyContent: 'space-between' }}>
        <span className={`estado ${post.estado}`}>{NOME_ESTADO[post.estado]}</span>
        <span style={{ color: 'var(--tinta-3)', fontSize: 12 }}>
          {minutosDeLeitura(corpo)} min de leitura
        </span>
      </div>
      <label className="campo">
        <span>Título</span>
        <input
          className="entrada"
          value={titulo}
          disabled={publicado}
          onChange={(e) => setTitulo(e.target.value)}
        />
      </label>
      <label className="campo">
        <span>Resumo</span>
        <input
          className="entrada"
          value={resumo}
          disabled={publicado}
          onChange={(e) => setResumo(e.target.value)}
        />
      </label>
      <label className="campo">
        <span>Texto (markdown)</span>
        <textarea
          className="entrada"
          rows={14}
          value={corpo}
          disabled={publicado}
          onChange={(e) => setCorpo(e.target.value)}
        />
      </label>
      {violacoes.length > 0 && (
        <div className="aviso">
          Fere a publicidade médica:{' '}
          {violacoes.map((v) => `${REGRA_CURTA[v.regra as Regra]} ("${v.trecho}")`).join(', ')}
        </div>
      )}
      {publicado ? (
        <div className="linha-acoes">
          <a
            className="botao"
            href={`/blog/${slugClinica}/${post.slug}`}
            target="_blank"
            rel="noreferrer"
          >
            Abrir post publicado ↗
          </a>
          <button
            type="button"
            className="botao"
            disabled={ocupado}
            title="O post sai do ar, volta a rascunho e precisa de nova revisão para publicar de novo"
            onClick={() =>
              rodar(
                () => painel(`/posts/${post.id}/despublicar`, { method: 'POST' }),
                'Saiu do ar. Corrija, revise e publique de novo.',
              )
            }
          >
            Tirar do ar para corrigir
          </button>
        </div>
      ) : (
        <>
          {alterado && (
            <button
              type="button"
              className="botao"
              disabled={ocupado}
              onClick={() =>
                rodar(
                  () =>
                    painel(`/posts/${post.id}`, { method: 'PUT', body: { titulo, resumo, corpo } }),
                  'Salvo. Precisa de nova revisão.',
                )
              }
            >
              Salvar alterações
            </button>
          )}
          {!alterado && post.estado === 'rascunho' && (
            <div className="linha-acoes">
              <input
                className="entrada"
                style={{ flex: 1 }}
                placeholder="Quem revisou (nome)"
                value={revisor}
                onChange={(e) => setRevisor(e.target.value)}
              />
              <button
                type="button"
                className="botao"
                disabled={ocupado || revisor.trim().length < 2}
                onClick={() =>
                  rodar(
                    () =>
                      painel(`/posts/${post.id}/revisao`, {
                        method: 'POST',
                        body: { revisadoPor: revisor },
                      }),
                    'Revisado.',
                  )
                }
              >
                Marcar como revisado
              </button>
            </div>
          )}
          <fieldset className="bloco" style={{ margin: 0 }}>
            <legend style={{ color: 'var(--tinta-2)', fontSize: 12 }}>
              Médico responsável (sai no rodapé do post)
            </legend>
            <div className="linha-acoes">
              <input
                className="entrada"
                style={{ flex: 2 }}
                aria-label="Nome"
                value={medico.nome}
                onChange={(e) => setMedico({ ...medico, nome: e.target.value })}
              />
              <input
                className="entrada"
                style={{ flex: 1 }}
                aria-label="CRM"
                value={medico.crm}
                onChange={(e) => setMedico({ ...medico, crm: e.target.value })}
              />
              <input
                className="entrada"
                style={{ flex: 1 }}
                aria-label="RQE"
                value={medico.rqe}
                onChange={(e) => setMedico({ ...medico, rqe: e.target.value })}
              />
            </div>
          </fieldset>
          {!previa.ok && (
            <p style={{ color: 'var(--tinta-2)', fontSize: 13, margin: 0 }}>
              Falta para publicar: {previa.pendencias.join('; ')}.
            </p>
          )}
          <button
            type="button"
            className="botao primario"
            disabled={ocupado || alterado || !previa.ok}
            onClick={() =>
              rodar(
                () => painel(`/posts/${post.id}/publicar`, { method: 'POST', body: medico }),
                'Publicado!',
              )
            }
          >
            Publicar
          </button>
        </>
      )}
      {retorno.ok && <p className="ok">{retorno.ok}</p>}
      {retorno.erro && (
        <p className="erro">
          {retorno.pendencias?.length ? retorno.pendencias.join('; ') : retorno.erro}
        </p>
      )}
    </div>
  )
}
