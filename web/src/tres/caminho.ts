import gsap from 'gsap'
import * as THREE from 'three'

export interface Parada {
  id: string
  /** Estado em que o nó fica quando o pedido chega nele. */
  estado: 'passou' | 'ok' | 'falhou'
  espera: number
}

export interface Trajeto {
  fontes: string[]
  paradas: Parada[]
}

export interface CoresCaminho {
  base: THREE.Color
  trilho: THREE.Color
  ok: THREE.Color
  falhou: THREE.Color
  passou: THREE.Color
  pacote: THREE.Color
}

/** O pedido andando: navegador, API em C#, cache e as fontes de dados, como moedas sobre a mesa. */
export class Caminho {
  readonly grupo = new THREE.Group()
  /** Menor em tela em pé. */
  tamanho = 1
  private nos = new Map<string, { moeda: THREE.Group; material: THREE.MeshLambertMaterial; estado: Parada['estado'] | null }>()
  private trilhos = new THREE.Group()
  private trilho = new THREE.MeshBasicMaterial()
  private pacote = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 16), new THREE.MeshBasicMaterial())
  private cores: CoresCaminho | null = null
  private linha: gsap.core.Timeline | null = null
  private trajeto: Trajeto = { fontes: [], paradas: [] }
  private mudou: () => void

  constructor(mudou: () => void) {
    this.mudou = mudou
    this.grupo.add(this.trilhos, this.pacote)
    this.pacote.visible = false
  }

  posicaoDe(id: string): THREE.Vector3 | null {
    return this.nos.get(id)?.moeda.position ?? null
  }

  definirCores(cores: CoresCaminho) {
    this.cores = cores
    this.trilho.color.copy(cores.trilho)
    this.pacote.material.color.copy(cores.pacote)
    for (const no of this.nos.values()) this.pintar(no)
  }

  private pintar(no: { material: THREE.MeshLambertMaterial; estado: Parada['estado'] | null }) {
    if (this.cores) no.material.color.copy(no.estado ? this.cores[no.estado] : this.cores.base)
  }

  private criarNo(id: string, x: number, z: number) {
    const moeda = new THREE.Group()
    const material = new THREE.MeshLambertMaterial()
    moeda.add(new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.45, 48).translate(0, 0.225, 0), material))
    for (const raio of [0.95, 0.68]) {
      const anel = new THREE.Mesh(new THREE.TorusGeometry(raio, 0.04, 8, 64), this.trilho)
      anel.rotation.x = Math.PI / 2
      anel.position.y = 0.47
      moeda.add(anel)
    }
    moeda.position.set(x, 0, z)
    this.grupo.add(moeda)
    const no = { moeda, material, estado: null }
    this.nos.set(id, no)
    this.pintar(no)
  }

  private ligar(de: string, para: string) {
    const a = this.posicaoDe(de)!
    const b = this.posicaoDe(para)!
    const barra = new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b), 0.06, 0.09), this.trilho)
    barra.position.copy(a).lerp(b, 0.5).setY(0.08)
    barra.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
    this.trilhos.add(barra)
  }

  definir(trajeto: Trajeto) {
    this.linha?.kill()
    this.linha = null
    this.trajeto = trajeto
    for (const no of this.nos.values()) {
      this.grupo.remove(no.moeda)
      no.moeda.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose())
      no.material.dispose()
    }
    this.nos.clear()
    for (const barra of [...this.trilhos.children]) {
      this.trilhos.remove(barra)
      ;(barra as THREE.Mesh).geometry.dispose()
    }
    this.pacote.visible = false

    this.criarNo('navegador', -9, 0)
    this.criarNo('api', -2.8, 0)
    this.criarNo('cache', -2.8, -5)
    this.ligar('navegador', 'api')
    this.ligar('api', 'cache')
    trajeto.fontes.forEach((fonte, i) => {
      this.criarNo(fonte, 7, (i - (trajeto.fontes.length - 1) / 2) * 4.2)
      this.ligar('api', fonte)
    })
  }

  /** Leva o pedido de parada em parada. Sem animação, só deixa os estados finais marcados. */
  tocar(parado: boolean) {
    this.linha?.kill()
    for (const no of this.nos.values()) {
      no.estado = null
      this.pintar(no)
    }
    const { paradas } = this.trajeto
    if (paradas.length === 0) return
    const chegar = (parada: Parada) => {
      const no = this.nos.get(parada.id)
      if (!no) return
      no.estado = parada.estado
      this.pintar(no)
      if (!parado) gsap.fromTo(no.moeda.scale, { y: 0.55 }, { y: 1, duration: 0.5, ease: 'back.out(3)', onUpdate: this.mudou })
      this.mudou()
    }
    if (parado) {
      paradas.forEach(chegar)
      return
    }

    const inicio = this.posicaoDe(paradas[0].id)!
    this.pacote.position.copy(inicio).setY(1.1)
    this.pacote.visible = true
    const linha = gsap.timeline({ onUpdate: this.mudou })
    linha.call(() => chegar(paradas[0]))
    let anterior = inicio
    for (const parada of paradas.slice(1)) {
      const destino = this.posicaoDe(parada.id)
      if (!destino) continue
      const de = anterior.clone()
      const passo = { t: 0 }
      linha.to(passo, {
        t: 1,
        duration: 0.6,
        ease: 'power1.inOut',
        onUpdate: () => {
          this.pacote.position.lerpVectors(de, destino, passo.t)
          this.pacote.position.y = 1.1 + Math.sin(Math.PI * passo.t) * 1.6
        },
        onComplete: () => chegar(parada),
      })
      linha.to({}, { duration: parada.espera })
      anterior = destino
    }
    this.linha = linha
  }

  aplicar(presenca: number) {
    this.grupo.scale.setScalar(Math.max(presenca * this.tamanho, 0.0001))
    this.grupo.visible = presenca > 0.001
  }

  destruir() {
    this.linha?.kill()
    this.definir({ fontes: [], paradas: [] })
  }
}
