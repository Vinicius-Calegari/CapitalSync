import gsap from 'gsap'
import * as THREE from 'three'
import { PALCO, type Vela } from '../dados.ts'
import { Blocos } from './blocos.ts'
import { Caminho, type Trajeto } from './caminho.ts'
import { Fitas, type Serie } from './fitas.ts'
import { materialGravado, materialGuilhoche } from './materiais.ts'

export interface Cores {
  alta: string
  baixa: string
  tinta: string
  gravura: string
  destaque: string
  moeda: string
}

const limitar = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v))
const suave = (t: number) => {
  const x = limitar(t)
  return x * x * (3 - 2 * x)
}

// Câmera de cada capítulo: cotação, comparação e caminho dos dados.
const CAMERAS = [
  { azimute: -0.3, polar: 1.26, distancia: 33, alvoY: 4.1, descer: 0.08, descerEmPe: 0.05 },
  { azimute: 0.46, polar: 1.12, distancia: 31, alvoY: 3.8, descer: 0.11, descerEmPe: 0.11 },
  { azimute: 0, polar: 0.74, distancia: 30, alvoY: 0.4, descer: 0.13, descerEmPe: 0.09 },
]

export class Palco {
  private renderer: THREE.WebGLRenderer
  private cena = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 300)
  private piso = materialGuilhoche()
  private gravado = materialGravado()
  private corpos = new Blocos(this.gravado, 0.75, 0)
  private pavios = new Blocos(this.gravado, 0.09, 0)
  private volumes = new Blocos(this.gravado, 0.4, 1.2)
  private stage = new THREE.Group()
  private fitas = new Fitas()
  private caminho = new Caminho(() => (this.sujo = true))
  private rotulos = new Map<string, HTMLElement>()
  private cores: Cores | null = null
  private velas: Vela[] = []
  private apontado: number | null = null
  private capitulo = 0
  private morph = { t: 1 }
  private revela = { t: 0 }
  private abertura = { t: 0 }
  private arrasto = { azimute: 0, polar: 0 }
  private camAtual = { ...CAMERAS[0], polar: 0.45, distancia: 44 }
  private largura = 1
  private altura = 1
  private sujo = true
  private caminhoTocado = false
  private anterior = 0
  private observador: ResizeObserver
  private soltar: (() => void)[] = []
  private parado: boolean

  aoApontar: (indice: number | null) => void = () => {}

  constructor(canvas: HTMLCanvasElement, parado: boolean) {
    this.parado = parado
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))

    const chao = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), this.piso)
    chao.position.y = -0.02
    chao.renderOrder = -1
    this.stage.add(this.corpos.malha, this.pavios.malha, this.volumes.malha, this.fitas.grupo)
    const sol = new THREE.DirectionalLight(0xffffff, 1.8)
    sol.position.set(-6, 12, 8)
    this.cena.add(chao, this.stage, this.caminho.grupo, new THREE.HemisphereLight(0xffffff, 0x445555, 1.5), sol)

    this.observador = new ResizeObserver(() => this.medir())
    this.observador.observe(canvas)
    this.medir()
    this.ligarEventos(canvas)

    // Enquanto os dados não chegam, a roseta vai se desenhando.
    if (parado) this.piso.uniforms.desenho.value = 1
    else gsap.to(this.piso.uniforms.desenho, { value: 1, duration: 2.6, ease: 'power2.inOut', onUpdate: () => (this.sujo = true) })

    this.renderer.setAnimationLoop((agora) => this.quadro(agora))
  }

  definirCores(cores: Cores) {
    this.cores = cores
    this.piso.uniforms.cor.value.set(cores.gravura)
    this.fitas.definirCorZero(cores.gravura)
    this.caminho.definirCores({
      base: new THREE.Color(cores.moeda),
      trilho: new THREE.Color(cores.gravura),
      ok: new THREE.Color(cores.alta),
      falhou: new THREE.Color(cores.baixa),
      passou: new THREE.Color(cores.destaque),
      pacote: new THREE.Color(cores.tinta),
    })
    if (this.velas.length) this.definirVelas(this.velas)
    this.sujo = true
  }

  definirVelas(velas: Vela[]) {
    this.velas = velas
    this.apontar(null)
    if (!this.cores) return
    const alta = new THREE.Color(this.cores.alta)
    const baixa = new THREE.Color(this.cores.baixa)
    const volume = new THREE.Color(this.cores.gravura)
    const cor = (v: Vela) => (v.sobe ? alta : baixa)
    this.corpos.definir(velas.map((v) => ({ x: v.x, y: v.corpoBase, largura: v.largura, altura: v.corpoAltura, cor: cor(v) })))
    this.pavios.definir(velas.map((v) => ({ x: v.x, y: v.pavioBase, largura: Math.min(v.largura * 0.16, 0.09), altura: v.pavioAltura, cor: cor(v) })))
    this.volumes.definir(velas.map((v) => ({ x: v.x, y: 0, largura: v.largura, altura: v.volumeAltura, cor: volume })))
    this.morph.t = this.parado ? 1 : 0
    gsap.to(this.morph, { t: 1, duration: this.parado ? 0 : 1.1, ease: 'none', overwrite: true, onUpdate: () => (this.sujo = true) })
    if (this.abertura.t === 0) {
      gsap.to(this.abertura, { t: 1, duration: this.parado ? 0 : 2.2, ease: 'power3.inOut', onUpdate: () => (this.sujo = true) })
    }
    this.sujo = true
  }

  definirSeries(series: Serie[]) {
    this.fitas.definir(series)
    this.revela.t = this.parado || this.capitulo < 0.5 ? 1 : 0
    this.fitas.revelar(this.revela.t)
    if (this.revela.t === 0) {
      gsap.to(this.revela, { t: 1, duration: 1.4, ease: 'power2.inOut', overwrite: true, onUpdate: () => {
        this.fitas.revelar(this.revela.t)
        this.sujo = true
      } })
    }
    this.sujo = true
  }

  definirTrajeto(trajeto: Trajeto) {
    this.caminho.definir(trajeto)
    this.caminhoTocado = false
    this.sujo = true
  }

  repetirCaminho() {
    this.caminho.tocar(this.parado)
    this.caminhoTocado = true
  }

  /** 0 = cotação, 1 = comparação, 2 = caminho; valores no meio são a transição. */
  definirCapitulo(capitulo: number) {
    this.capitulo = limitar(capitulo, 0, 2)
    if (this.capitulo > 0.05) this.apontar(null)
    this.sujo = true
  }

  registrarRotulo(id: string, el: HTMLElement | null) {
    if (el) this.rotulos.set(id, el)
    else this.rotulos.delete(id)
    this.sujo = true
  }

  apontar(indice: number | null) {
    if (indice === this.apontado) return
    this.apontado = indice
    if (this.cores) {
      const tinta = new THREE.Color(this.cores.tinta)
      this.velas.forEach((v, i) => {
        const cor = i === indice ? tinta : new THREE.Color(v.sobe ? this.cores!.alta : this.cores!.baixa)
        this.corpos.pintar(i, cor)
        this.pavios.pintar(i, cor)
      })
    }
    this.aoApontar(indice)
    this.sujo = true
  }

  private ligarEventos(canvas: HTMLCanvasElement) {
    const raio = new THREE.Raycaster()
    const plano = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    const ponto = new THREE.Vector3()
    const tela = new THREE.Vector2()
    let inicio: { x: number; y: number; azimute: number; polar: number } | null = null

    const procurar = (e: PointerEvent) => {
      if (this.capitulo > 0.05 || this.velas.length === 0) return
      const caixa = canvas.getBoundingClientRect()
      tela.set(((e.clientX - caixa.left) / caixa.width) * 2 - 1, -((e.clientY - caixa.top) / caixa.height) * 2 + 1)
      raio.setFromCamera(tela, this.camera)
      if (!raio.ray.intersectPlane(plano, ponto)) return this.apontar(null)
      const x = ponto.x / this.stage.scale.x
      const y = ponto.y / this.stage.scale.y
      if (Math.abs(x) > PALCO.largura / 2 || y < -0.5 || y > PALCO.chao + PALCO.altura + 1) return this.apontar(null)
      const passo = PALCO.largura / this.velas.length
      this.apontar(limitar(Math.floor((x + PALCO.largura / 2) / passo), 0, this.velas.length - 1))
    }
    const descer = (e: PointerEvent) => {
      inicio = { x: e.clientX, y: e.clientY, ...this.arrasto }
      procurar(e)
    }
    const mover = (e: PointerEvent) => {
      if (inicio && e.buttons > 0) {
        this.arrasto.azimute = limitar(inicio.azimute - (e.clientX - inicio.x) * 0.005, -0.8, 0.8)
        // No toque, arrastar na vertical é rolar a página.
        if (e.pointerType === 'mouse') this.arrasto.polar = limitar(inicio.polar - (e.clientY - inicio.y) * 0.003, -0.55, 0.25)
        this.sujo = true
      }
      procurar(e)
    }
    const subir = () => (inicio = null)
    const sair = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.apontar(null)
    }
    const zerar = () => {
      this.arrasto = { azimute: 0, polar: 0 }
      this.sujo = true
    }

    // Arrastar o palco não deve selecionar o texto por cima dele.
    const semSelecao = (e: MouseEvent) => e.preventDefault()
    canvas.addEventListener('mousedown', semSelecao)
    canvas.addEventListener('pointerdown', descer)
    canvas.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', subir)
    canvas.addEventListener('pointerleave', sair)
    canvas.addEventListener('dblclick', zerar)
    this.soltar.push(() => {
      canvas.removeEventListener('mousedown', semSelecao)
      canvas.removeEventListener('pointerdown', descer)
      canvas.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', subir)
      canvas.removeEventListener('pointerleave', sair)
      canvas.removeEventListener('dblclick', zerar)
    })
  }

  private medir() {
    const canvas = this.renderer.domElement
    this.largura = canvas.clientWidth || 1
    this.altura = canvas.clientHeight || 1
    this.renderer.setSize(this.largura, this.altura, false)
    this.camera.aspect = this.largura / this.altura
    // Em tela em pé o gráfico fica mais estreito e mais alto, e o caminho desce em vez de ir para o lado.
    const emPe = this.camera.aspect < 0.9
    this.stage.scale.set(emPe ? 0.6 : 1, emPe ? 1.3 : 1, 1)
    this.caminho.grupo.rotation.y = emPe ? -Math.PI / 2 : 0
    this.caminho.tamanho = emPe ? 0.78 : 1
    this.sujo = true
  }

  private quadro(agora: number) {
    const dt = Math.min((agora - this.anterior) / 1000, 0.05)
    this.anterior = agora

    // Câmera: interpola entre os capítulos e segue o alvo com amortecimento.
    const i = Math.min(Math.floor(this.capitulo), 1)
    const t = suave(this.capitulo - i)
    const a = CAMERAS[i]
    const b = CAMERAS[i + 1]
    const mistura = (k: keyof typeof a) => a[k] + (b[k] - a[k]) * t
    const emPe = this.camera.aspect < 0.9
    const larguraNecessaria = 23 * this.stage.scale.x
    const caber = larguraNecessaria / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect)
    const abrir = this.abertura.t
    const alvo = {
      azimute: mistura('azimute') * (emPe ? 0.5 : 1) + this.arrasto.azimute,
      polar: THREE.MathUtils.lerp(0.45, mistura('polar') + this.arrasto.polar, abrir),
      distancia: Math.max(mistura('distancia'), caber) * THREE.MathUtils.lerp(1.45, 1, abrir),
      alvoY: mistura('alvoY') * (emPe ? 1.15 : 1),
      descer: mistura(emPe ? 'descerEmPe' : 'descer'),
    }
    const k = this.parado ? 1 : 1 - Math.exp(-dt * 7)
    let movendo = false
    for (const chave of Object.keys(alvo) as (keyof typeof alvo)[]) {
      const falta = alvo[chave] - this.camAtual[chave]
      if (Math.abs(falta) > 0.0005) {
        this.camAtual[chave] += falta * k
        movendo = true
      }
    }
    if (!movendo && !this.sujo) return
    this.sujo = false

    const c = this.camAtual
    this.camera.position.set(
      c.distancia * Math.sin(c.polar) * Math.sin(c.azimute),
      c.alvoY + c.distancia * Math.cos(c.polar),
      c.distancia * Math.sin(c.polar) * Math.cos(c.azimute),
    )
    this.camera.lookAt(0, c.alvoY, 0)
    this.camera.setViewOffset(this.largura, this.altura, 0, -this.altura * c.descer, this.largura, this.altura)

    const cap = this.capitulo
    const velasPresenca = 1 - suave(cap / 0.65)
    const fitasPresenca = suave((cap - 0.35) / 0.65) * (1 - suave((cap - 1) / 0.65))
    const caminhoPresenca = suave((cap - 1.35) / 0.65)
    this.corpos.aplicar(this.morph.t, velasPresenca)
    this.pavios.aplicar(this.morph.t, velasPresenca)
    this.volumes.aplicar(this.morph.t, velasPresenca)
    this.fitas.aplicar(fitasPresenca)
    this.caminho.aplicar(caminhoPresenca)
    if (cap > 1.85 && !this.caminhoTocado) this.repetirCaminho()
    if (cap < 1.3) this.caminhoTocado = false

    this.renderer.render(this.cena, this.camera)
    this.posicionarRotulos(velasPresenca, fitasPresenca, caminhoPresenca)
  }

  private posicionarRotulos(velas: number, fitas: number, caminho: number) {
    if (this.rotulos.size === 0) return
    this.cena.updateMatrixWorld()
    const v = new THREE.Vector3()
    const pontas: { el: HTMLElement; x: number; y: number }[] = []
    for (const [id, el] of this.rotulos) {
      const [tipo, nome] = id.split(':')
      let presenca = 0
      if (tipo === 'zero') {
        v.set(-PALCO.largura / 2 - 0.3, 0, 0).applyMatrix4(this.fitas.grupo.matrixWorld)
        presenca = fitas
      } else if (tipo === 'fita' && this.fitas.pontas[Number(nome)]) {
        v.copy(this.fitas.pontas[Number(nome)]).applyMatrix4(this.fitas.grupo.matrixWorld)
        presenca = fitas
      } else if (tipo === 'no') {
        const p = this.caminho.posicaoDe(nome)
        if (p) {
          v.set(p.x, 1.7, p.z).applyMatrix4(this.caminho.grupo.matrixWorld)
          presenca = caminho
        }
      } else if (tipo === 'dica' && this.apontado !== null && this.velas[this.apontado]) {
        const vela = this.velas[this.apontado]
        v.set(vela.x, vela.pavioBase + vela.pavioAltura, 0).applyMatrix4(this.stage.matrixWorld)
        presenca = velas
      }
      v.project(this.camera)
      const x = ((v.x + 1) / 2) * this.largura
      const y = ((1 - v.y) / 2) * this.altura
      const posicao = { el, x: limitar(x - el.offsetWidth / 2, 8, this.largura - el.offsetWidth - 8), y: y - el.offsetHeight - 6 }
      el.style.opacity = String(suave((presenca - 0.6) / 0.4))
      if (tipo === 'fita') pontas.push(posicao)
      else el.style.transform = `translate(${posicao.x}px, ${posicao.y}px)`
    }
    pontas.sort((a, b) => a.y - b.y)
    pontas.forEach((p, i) => {
      if (i > 0) p.y = Math.max(p.y, pontas[i - 1].y + pontas[i - 1].el.offsetHeight + 4)
      p.el.style.transform = `translate(${p.x}px, ${p.y}px)`
    })
  }

  destruir() {
    this.renderer.setAnimationLoop(null)
    this.observador.disconnect()
    this.soltar.forEach((f) => f())
    gsap.killTweensOf([this.morph, this.revela, this.abertura, this.piso.uniforms.desenho])
    this.fitas.limpar()
    this.caminho.destruir()
    this.renderer.dispose()
  }
}
