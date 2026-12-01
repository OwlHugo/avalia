import { describe, expect, it } from 'vitest'
import { verificarTexto } from './conformidade.ts'

const regrasDe = (texto: string) => verificarTexto(texto).map((v) => v.regra)

describe('verificarTexto', () => {
  it.each([
    ['Resultado garantido em 30 dias!', 'promessa_de_resultado'],
    ['Lipo sem riscos e sem cicatriz', 'promessa_de_resultado'],
    ['Garantimos o resultado que você sonha', 'promessa_de_resultado'],
    ['Com o Dr. Paulo não tem como dar errado', 'promessa_de_resultado'],
    ['O melhor cirurgião de Cuiabá', 'superlativo'],
    ['Somos referência nacional em rinoplastia', 'superlativo'],
    ['Técnica revolucionária de lipo', 'sensacionalismo'],
    ['Um resultado milagroso', 'sensacionalismo'],
    ['Conquiste o corpo dos sonhos', 'sensacionalismo'],
    ['Sorteio de uma harmonização para quem compartilhar', 'mercantilizacao'],
    ['Pague a abdominoplastia e ganhe a lipo de brinde', 'mercantilizacao'],
    ['Pelo que você contou, você precisa fazer uma abdominoplastia', 'conduta_medica'],
    ['Recomendo a mamoplastia para o seu caso', 'conduta_medica'],
    ['Isso parece infecção, passa uma pomada', 'conduta_medica'],
  ])('"%s" fere %s', (texto, regra) => {
    expect(regrasDe(texto)).toContain(regra)
  })

  it.each([
    'A avaliação custa R$ 350 e dura cerca de 45 minutos.',
    'Toda cirurgia tem riscos, que o cirurgião explica na avaliação.',
    'O resultado depende de cada paciente e da recuperação.',
    'Quem indica o procedimento é o cirurgião, depois de examinar você.',
    'Temos horário na quarta às 15h. Quer que eu reserve?',
    'A clínica fica no centro e tem estacionamento.',
  ])('"%s" passa', (texto) => {
    expect(verificarTexto(texto)).toEqual([])
  })

  it('ignora acento e caixa', () => {
    expect(regrasDe('RESULTADO GARANTIDO')).toEqual(['promessa_de_resultado'])
    expect(regrasDe('técnica MILAGROSA')).toEqual(['sensacionalismo'])
  })
})
