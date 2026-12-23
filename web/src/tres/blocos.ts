import * as THREE from 'three'

export interface Alvo {
  x: number
  y: number
  largura: number
  altura: number
  cor: THREE.Color
}

const CAPACIDADE = 200
const suave = (t: number) => 1 - (1 - t) ** 3

/** Um conjunto de blocos instanciados que se transformam de um desenho para o próximo, em onda. */
export class Blocos {
  readonly malha: THREE.InstancedMesh
  private de = new Float32Array(CAPACIDADE * 4)
  private para = new Float32Array(CAPACIDADE * 4)
  private atual = new Float32Array(CAPACIDADE * 4)
  private quantos = 0
  private desenhar = 0
  private m = new THREE.Matrix4()
  private profundidade: number

  constructor(material: THREE.Material, profundidade: number, z: number) {
    this.profundidade = profundidade
    const caixa = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
    this.malha = new THREE.InstancedMesh(caixa, material, CAPACIDADE)
    this.malha.position.z = z
    this.malha.frustumCulled = false
    const branco = new THREE.Color(1, 1, 1)
    for (let i = 0; i < CAPACIDADE; i++) this.malha.setColorAt(i, branco)
    this.malha.count = 0
  }

  definir(alvos: Alvo[]) {
    const n = Math.min(alvos.length, CAPACIDADE)
    const antes = this.desenhar
    this.de.set(this.atual)
    for (let i = 0; i < Math.max(n, antes); i++) {
      const o = i * 4
      const alvo = alvos[i]
      if (i < n) {
        this.para.set([alvo.x, alvo.y, alvo.largura, alvo.altura], o)
        this.malha.setColorAt(i, alvo.cor)
        // Bloco novo nasce do chão, já no lugar.
        if (i >= antes) this.de.set([alvo.x, 0, alvo.largura, 0], o)
      } else {
        this.para.set([this.de[o], 0, 0, 0], o)
      }
    }
    this.quantos = n
    this.desenhar = Math.max(n, antes)
    this.malha.count = this.desenhar
    if (this.malha.instanceColor) this.malha.instanceColor.needsUpdate = true
  }

  pintar(indice: number, cor: THREE.Color) {
    if (indice >= this.quantos) return
    this.malha.setColorAt(indice, cor)
    if (this.malha.instanceColor) this.malha.instanceColor.needsUpdate = true
  }

  /** `t` é o andamento da transformação; `presenca` achata tudo no chão na troca de capítulo. */
  aplicar(t: number, presenca: number) {
    for (let i = 0; i < this.desenhar; i++) {
      const o = i * 4
      const local = suave(Math.min(1, Math.max(0, t * 1.6 - (0.6 * i) / this.desenhar)))
      for (let k = 0; k < 4; k++) this.atual[o + k] = this.de[o + k] + (this.para[o + k] - this.de[o + k]) * local
      const largura = this.atual[o + 2]
      this.m.makeScale(largura, Math.max(this.atual[o + 3] * presenca, 0.0001), largura > 0 ? this.profundidade : 0)
      this.m.setPosition(this.atual[o], this.atual[o + 1] * presenca, 0)
      this.malha.setMatrixAt(i, this.m)
    }
    if (t >= 1) {
      this.desenhar = this.quantos
      this.malha.count = this.quantos
    }
    this.malha.instanceMatrix.needsUpdate = true
    this.malha.visible = presenca > 0.001
  }
}
