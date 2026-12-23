import * as THREE from 'three'
import { PALCO } from '../dados.ts'
import { materialFita } from './materiais.ts'

export interface Serie {
  valores: number[]
  cor: string
}

const PROFUNDIDADE = 0.55

function faixa(pontos: THREE.Vector2[], a: (p: THREE.Vector2) => [number, number, number], b: (p: THREE.Vector2) => [number, number, number]) {
  const posicoes: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  pontos.forEach((p, i) => {
    const u = i / Math.max(pontos.length - 1, 1)
    posicoes.push(...a(p), ...b(p))
    uvs.push(u, 0, u, 1)
    if (i > 0) {
      const n = i * 2
      indices.push(n - 2, n - 1, n, n - 1, n + 1, n)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  return g
}

/** Variação percentual de cada ativo como uma fita, todas a partir da mesma linha do zero. */
export class Fitas {
  readonly grupo = new THREE.Group()
  /** Ponta direita de cada fita, para os rótulos. */
  pontas: THREE.Vector3[] = []
  zero = PALCO.chao
  private materiais: THREE.ShaderMaterial[] = []
  private linhaZero = new THREE.Mesh(
    new THREE.BoxGeometry(PALCO.largura + 0.6, 0.035, 0.035),
    new THREE.MeshBasicMaterial({ color: 0x888888 }),
  )

  definirCorZero(cor: string) {
    this.linhaZero.material.color.set(cor)
  }

  definir(series: Serie[]) {
    this.limpar()
    const todos = series.flatMap((s) => s.valores)
    if (todos.length === 0) return
    const min = Math.min(0, ...todos)
    const max = Math.max(0, ...todos)
    const alcance = max - min || 1
    this.zero = PALCO.chao + ((0 - min) / alcance) * PALCO.altura
    this.linhaZero.position.set(0, 0, 0)
    this.grupo.add(this.linhaZero)

    series.forEach((serie, ordem) => {
      const z = ((series.length - 1) / 2 - ordem) * 1.7
      const total = serie.valores.length
      const pontos = serie.valores.map(
        (v, i) => new THREE.Vector2(
          -PALCO.largura / 2 + (PALCO.largura * i) / Math.max(total - 1, 1),
          ((v - min) / alcance) * PALCO.altura + PALCO.chao - this.zero,
        ),
      )
      // As alturas são relativas ao zero: o grupo achata em torno dele na troca de capítulo.
      const topo = faixa(pontos, (p) => [p.x, p.y, z + PROFUNDIDADE / 2], (p) => [p.x, p.y, z - PROFUNDIDADE / 2])
      const borda = faixa(pontos, (p) => [p.x, p.y - 0.14, z + PROFUNDIDADE / 2], (p) => [p.x, p.y, z + PROFUNDIDADE / 2])
      const cortina = faixa(pontos, (p) => [p.x, 0, z], (p) => [p.x, p.y, z])
      const solido = materialFita(false)
      const veu = materialFita(true)
      for (const m of [solido, veu]) {
        m.uniforms.cor.value.set(serie.cor)
        this.materiais.push(m)
      }
      this.grupo.add(new THREE.Mesh(topo, solido), new THREE.Mesh(borda, solido), new THREE.Mesh(cortina, veu))
      const ultimo = pontos[pontos.length - 1]
      this.pontas.push(new THREE.Vector3(ultimo.x, ultimo.y, z))
    })
  }

  revelar(t: number) {
    for (const m of this.materiais) m.uniforms.revela.value = t
  }

  aplicar(presenca: number) {
    this.grupo.position.y = this.zero * presenca
    this.grupo.scale.y = Math.max(presenca, 0.0001)
    this.grupo.visible = presenca > 0.001
  }

  limpar() {
    for (const filho of [...this.grupo.children]) {
      this.grupo.remove(filho)
      if (filho instanceof THREE.Mesh && filho !== this.linhaZero) filho.geometry.dispose()
    }
    for (const m of this.materiais) m.dispose()
    this.materiais = []
    this.pontas = []
  }
}
