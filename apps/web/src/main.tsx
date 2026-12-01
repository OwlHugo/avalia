import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ErroApi, painel, token } from './api.ts'
import { Inicio } from './inicio/Inicio.tsx'
import { Painel } from './Painel.tsx'
import '@fontsource-variable/familjen-grotesk'
import '@fontsource/caveat/500.css'
import './estilo.css'

const TOKEN_DEMO = 'demo-avalia'

const Entrar = ({ entrou }: { entrou: () => void }) => {
  const [valor, setValor] = useState(TOKEN_DEMO)
  const [erro, setErro] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    token.gravar(valor.trim())
    try {
      await painel('/clinica')
      entrou()
    } catch (err) {
      token.apagar()
      setErro(
        err instanceof ErroApi && err.status === 401
          ? 'Esse token não é de nenhuma clínica.'
          : 'A API não respondeu. Tente de novo em instantes.',
      )
    } finally {
      setOcupado(false)
    }
  }
  return (
    <div className="entrar">
      <form className="bloco" onSubmit={enviar}>
        <a className="voltar" href="/">
          ← Voltar para a apresentação
        </a>
        <h2>Painel da clínica</h2>
        <p style={{ margin: 0, color: 'var(--tinta-2)' }}>
          Esta é a clínica de demonstração. O token já vem preenchido, é só entrar.
        </p>
        <label className="campo">
          <span>Token da clínica</span>
          <input className="entrada" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        {erro && <p className="erro">{erro}</p>}
        <button type="submit" className="botao primario" disabled={ocupado}>
          {ocupado ? 'Entrando…' : 'Entrar no painel'}
        </button>
      </form>
    </div>
  )
}

const AreaDoPainel = () => {
  const [logado, setLogado] = useState(Boolean(token.ler()))
  if (!logado) return <Entrar entrou={() => setLogado(true)} />
  return (
    <Painel
      sair={() => {
        token.apagar()
        setLogado(false)
      }}
    />
  )
}

const Raiz = () => (location.pathname.startsWith('/painel') ? <AreaDoPainel /> : <Inicio />)

const raiz = document.getElementById('raiz')
if (raiz) createRoot(raiz).render(<Raiz />)
