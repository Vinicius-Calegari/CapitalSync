export function moeda(valor: number | null | undefined, codigo?: string | null): string {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return '—'
  const usar = codigo || 'USD'
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: usar, maximumFractionDigits: 2 }).format(valor)
  } catch {
    return `${usar} ${Number(valor).toFixed(2)}`
  }
}

export function porcento(valor: number | null | undefined): string {
  const n = Number(valor ?? 0)
  return `${n > 0 ? '+' : ''}${n.toFixed(2).replace('.', ',')}%`
}

export const sentido = (valor: number | null | undefined) =>
  Number(valor ?? 0) > 0 ? 'alta' : Number(valor ?? 0) < 0 ? 'baixa' : 'igual'

export const compacto = (valor: number) =>
  new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(valor)

// Os pontos diários chegam à meia-noite (UTC ou de Brasília): formatar em UTC mantém o dia certo.
export const diaCurto = (data: string) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(data))

export const diaLongo = (data: string) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(data))

export const dataHora = (data: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(data))
