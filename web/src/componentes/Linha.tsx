import type { KeyboardEvent, PointerEvent } from 'react'
import type { Ponto } from '../api.ts'
import { diaCurto, diaLongo, moeda } from '../formato.ts'

const L = 860
const A = 320

/** O gráfico de linha comum: a mesma informação sem 3D. */
export function Linha({ pontos, codigoMoeda, apontado, aoApontar, rotulo }: {
  pontos: Ponto[]
  codigoMoeda: string
  apontado: number | null
  aoApontar: (i: number | null) => void
  rotulo: string
}) {
  if (pontos.length === 0) return <p className="vazio">Sem histórico para este período.</p>
  const precos = pontos.map((p) => p.fechamento)
  const min = Math.min(...precos)
  const faixa = Math.max(...precos) - min || 1
  const xy = precos.map((v, i) => [(L / Math.max(pontos.length - 1, 1)) * i, A - 16 - ((v - min) / faixa) * (A - 32)])
  const linha = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const tendencia = precos.at(-1)! >= precos[0] ? 'alta' : 'baixa'
  const marcado = apontado !== null && pontos[apontado] ? apontado : null

  const ponteiro = (e: PointerEvent<SVGSVGElement>) => {
    const caixa = e.currentTarget.getBoundingClientRect()
    const r = Math.min(1, Math.max(0, (e.clientX - caixa.left) / caixa.width))
    aoApontar(Math.round(r * (pontos.length - 1)))
  }
  const teclar = (e: KeyboardEvent) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1, Home: -pontos.length, End: pontos.length }[e.key]
    if (passo === undefined) return
    e.preventDefault()
    aoApontar(Math.min(pontos.length - 1, Math.max(0, (marcado ?? pontos.length - 1) + passo)))
  }

  return (
    <div className={`linha ${tendencia}`}>
      <div className="quadro">
        <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" role="img" aria-label={rotulo} tabIndex={0}
          onPointerMove={ponteiro} onPointerDown={ponteiro} onPointerLeave={() => aoApontar(null)} onBlur={() => aoApontar(null)} onKeyDown={teclar}>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} className="grade" x1="0" x2={L} y1={A * f} y2={A * f} />)}
          <path className="area" d={`${linha} L${L} ${A} L0 ${A} Z`} />
          <path className="traco" d={linha} />
          {marcado !== null && <line className="cruz" x1={xy[marcado][0]} x2={xy[marcado][0]} y1="0" y2={A} />}
        </svg>
        {marcado !== null && (
          <>
            <span className="ponto" style={{ left: `${(xy[marcado][0] / L) * 100}%`, top: `${(xy[marcado][1] / A) * 100}%` }} />
            <div className="balao" style={{ left: `${Math.min(86, Math.max(14, (xy[marcado][0] / L) * 100))}%` }}>
              <span>{diaLongo(pontos[marcado].data)}</span>
              <strong>{moeda(pontos[marcado].fechamento, codigoMoeda)}</strong>
            </div>
          </>
        )}
      </div>
      <div className="datas" aria-hidden="true">
        <span>{diaCurto(pontos[0].data)}</span>
        <span>{diaCurto(pontos[Math.floor(pontos.length / 2)].data)}</span>
        <span>{diaCurto(pontos.at(-1)!.data)}</span>
      </div>
    </div>
  )
}
