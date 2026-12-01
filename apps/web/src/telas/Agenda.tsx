import { useState } from 'react'
import { type Consulta, painel } from '../api.ts'
import { formatarDataHora, telefoneLegivel, useDados } from '../util.ts'

interface Linha {
  consulta: Consulta
  nome: string | null
  telefone: string
}

const STATUS: Record<Consulta['status'], string> = {
  agendada: 'Agendada',
  confirmada: 'Confirmada',
  compareceu: 'Compareceu',
  faltou: 'Faltou',
  cancelada: 'Cancelada',
}

export const Agenda = ({
  abrir,
  versao,
  mudou,
}: {
  abrir: (id: string) => void
  versao: number
  mudou: () => void
}) => {
  const { dados, erro, recarregar } = useDados(() => painel<Linha[]>('/consultas'), versao)
  const [ocupado, setOcupado] = useState<string>()

  const marcar = async (id: string, status: Consulta['status']) => {
    setOcupado(id)
    try {
      await painel(`/consultas/${id}/status`, { method: 'POST', body: { status } })
      await recarregar()
      mudou()
    } finally {
      setOcupado(undefined)
    }
  }

  return (
    <>
      <div className="cabeca">
        <div>
          <h1>Agenda de avaliações</h1>
          <p>Confirmação na véspera às 10h e lembrete 2h antes saem sozinhos pelo WhatsApp.</p>
        </div>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {dados && dados.length === 0 && (
        <p className="vazio">Nenhuma avaliação marcada. Marque pelo card do lead no funil.</p>
      )}
      {dados && dados.length > 0 && (
        <table className="tabela">
          <thead>
            <tr>
              <th>Quando</th>
              <th>Paciente</th>
              <th>Status</th>
              <th aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {dados.map(({ consulta: c, nome, telefone }) => (
              <tr key={c.id}>
                <td>{formatarDataHora(c.inicio)}</td>
                <td>
                  <button type="button" className="botao pequeno" onClick={() => abrir(c.leadId)}>
                    {nome ?? telefoneLegivel(telefone)}
                  </button>
                </td>
                <td>{STATUS[c.status]}</td>
                <td>
                  {(c.status === 'agendada' || c.status === 'confirmada') && (
                    <div className="linha-acoes">
                      <button
                        type="button"
                        className="botao pequeno"
                        disabled={ocupado === c.id}
                        onClick={() => marcar(c.id, 'compareceu')}
                      >
                        Compareceu
                      </button>
                      <button
                        type="button"
                        className="botao pequeno"
                        disabled={ocupado === c.id}
                        onClick={() => marcar(c.id, 'faltou')}
                      >
                        Faltou
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
