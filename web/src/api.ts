export interface Ativo {
  codigo: string
  nomeAtivo: string
  tipoAtivo: string
  mercado: string
  precoAtual: number
  variacaoPercentual: number
  variacaoAbsoluta: number
  moeda: string
  abertura: number
  maximaDia: number
  minimaDia: number
  fechamentoAnterior: number
  volume: number
  origemConsulta: string
  ultimaAtualizacaoUtc: string
}

export interface Ponto {
  data: string
  abertura: number
  fechamento: number
  maxima: number
  minima: number
  volume: number
}

export interface Etapa {
  fonte: string
  resultado: 'ok' | 'nao-encontrado' | 'indisponivel' | 'falhou'
  duracaoMs: number
}

export interface Consulta {
  ativo: Ativo
  periodoDias: number
  historico: Ponto[]
  rastro?: Etapa[]
  doCache?: boolean
  duracaoMs?: number
}

export interface Sugestao {
  codigo: string
  nome: string
  categoria: string
  preco?: number | null
  variacao?: number | null
  moeda?: string | null
}

export interface Lote {
  ativos: Ativo[]
  erros: { codigo: string; mensagem: string }[]
}

// Vazio no Render (mesma origem); endereço da API no build do GitHub Pages.
const BASE: string = import.meta.env.VITE_API_URL ?? ''

/** Recusa que a API explicou: não adianta tentar de novo. */
export class ErroApi extends Error {}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/**
 * O servidor gratuito dorme. Enquanto ele acorda, o pedido falha na rede ou volta
 * uma página que não é JSON; nesses casos (e só neles) tenta de novo.
 */
export async function pedir<T>(caminho: string, { insistirPorMs = 90_000 } = {}): Promise<T> {
  const limite = Date.now() + insistirPorMs
  for (;;) {
    let resposta: Response | null = null
    try {
      resposta = await fetch(BASE + caminho, { headers: { Accept: 'application/json' } })
    } catch {
      resposta = null
    }
    if (resposta?.status === 429) throw new ErroApi('Muitas consultas seguidas. Espere um minuto e tente de novo.')
    if (resposta?.headers.get('content-type')?.includes('json')) {
      const corpo = await resposta.json()
      if (resposta.ok) return corpo as T
      throw new ErroApi(corpo?.mensagem ?? 'Não foi possível consultar agora. Tente de novo em instantes.')
    }
    if (Date.now() + 3000 > limite) throw new ErroApi('O servidor não respondeu. Tente de novo em instantes.')
    await esperar(3000)
  }
}

export const consultar = (codigo: string, periodo: number) =>
  pedir<Consulta>(`/api/ativos/consultar?ativo=${encodeURIComponent(codigo)}&periodo=${periodo}`)
