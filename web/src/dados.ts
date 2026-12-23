/** Contas puras sobre o histórico, separadas do 3D para poderem ser testadas. */
export interface PontoBase {
  data: string
  abertura: number
  fechamento: number
  maxima: number
  minima: number
  volume: number
}

export interface Vela {
  /** Posição no palco, de -largura/2 a +largura/2. */
  x: number
  largura: number
  corpoBase: number
  corpoAltura: number
  pavioBase: number
  pavioAltura: number
  volumeAltura: number
  sobe: boolean
}

export const PALCO = { largura: 20, altura: 6.4, chao: 1.1, volume: 1 }

export function velas(historico: PontoBase[]): Vela[] {
  if (historico.length === 0) return []
  // Fontes sem máxima/mínima devolvem zero: nesse caso o corpo define os extremos.
  const itens = historico.map((p) => {
    const abertura = p.abertura || p.fechamento
    const alto = Math.max(p.maxima || 0, abertura, p.fechamento)
    const baixo = Math.min(p.minima || Infinity, abertura, p.fechamento)
    return { abertura, fechamento: p.fechamento, alto, baixo, volume: p.volume }
  })
  const min = Math.min(...itens.map((i) => i.baixo))
  const max = Math.max(...itens.map((i) => i.alto))
  const faixa = max - min || 1
  const y = (preco: number) => PALCO.chao + ((preco - min) / faixa) * PALCO.altura
  const passo = PALCO.largura / itens.length
  const maiorVolume = Math.max(...itens.map((i) => i.volume), 0)

  return itens.map((i, indice) => {
    const base = y(Math.min(i.abertura, i.fechamento))
    return {
      x: -PALCO.largura / 2 + passo * (indice + 0.5),
      largura: Math.min(passo * 0.64, 1.1),
      corpoBase: base,
      // Um dia sem variação ainda precisa aparecer.
      corpoAltura: Math.max(y(Math.max(i.abertura, i.fechamento)) - base, 0.06),
      pavioBase: y(i.baixo),
      pavioAltura: Math.max(y(i.alto) - y(i.baixo), 0.06),
      volumeAltura: maiorVolume > 0 ? (i.volume / maiorVolume) * PALCO.volume : 0,
      sobe: i.fechamento >= i.abertura,
    }
  })
}

export function resumo(historico: PontoBase[]) {
  if (historico.length === 0) return null
  const fechamentos = historico.map((p) => p.fechamento)
  const primeiro = fechamentos[0]
  const ultimo = fechamentos[fechamentos.length - 1]
  return {
    maxima: Math.max(...fechamentos),
    minima: Math.min(...fechamentos),
    variacao: primeiro !== 0 ? ((ultimo - primeiro) / primeiro) * 100 : 0,
  }
}

/**
 * Variação percentual de cada ativo desde a primeira data que todos têm.
 * Bolsa fecha no fim de semana e cripto não: nos buracos vale o último fechamento.
 */
export function comparar(series: { codigo: string; historico: PontoBase[] }[]) {
  const usar = series.filter((s) => s.historico.length > 0)
  if (usar.length === 0) return { datas: [] as string[], series: [] as { codigo: string; valores: number[] }[] }
  const porDia = usar.map((s) => new Map(s.historico.map((p) => [p.data.slice(0, 10), p.fechamento])))
  const inicio = porDia.map((m) => [...m.keys()].sort()[0]).sort().at(-1)!
  const datas = [...new Set(porDia.flatMap((m) => [...m.keys()]))].filter((d) => d >= inicio).sort()

  return {
    datas,
    series: usar.map((s, i) => {
      const mapa = porDia[i]
      const antes = [...mapa.keys()].filter((d) => d <= inicio).sort().at(-1)!
      let ultimo = mapa.get(antes)!
      const base = ultimo || 1
      return {
        codigo: s.codigo,
        valores: datas.map((d) => {
          ultimo = mapa.get(d) ?? ultimo
          return ((ultimo - base) / base) * 100
        }),
      }
    }),
  }
}
