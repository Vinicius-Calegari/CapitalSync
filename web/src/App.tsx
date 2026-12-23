import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { consultar, pedir, type Ativo, type Consulta, type Lote, type Sugestao } from './api.ts'
import { Busca } from './componentes/Busca.tsx'
import { Linha } from './componentes/Linha.tsx'
import { Preco } from './componentes/Preco.tsx'
import { comparar, resumo, velas } from './dados.ts'
import amostra from './dados/amostra.json'
import { compacto, dataHora, diaLongo, moeda, porcento, sentido } from './formato.ts'
import type { Trajeto } from './tres/caminho.ts'
import type { Palco } from './tres/palco.ts'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const PERIODOS = [7, 30, 90, 180]
const PADRAO_COMPARAR = ['PETR4', 'VALE3', 'BTC']
const ATALHOS: Sugestao[] = [
  { codigo: 'PETR4', nome: 'Petrobras', categoria: 'Bolsa brasileira' },
  { codigo: 'VALE3', nome: 'Vale', categoria: 'Bolsa brasileira' },
  { codigo: 'AAPL', nome: 'Apple', categoria: 'Ações internacionais' },
  { codigo: 'MSFT', nome: 'Microsoft', categoria: 'Tecnologia' },
  { codigo: 'BTC', nome: 'Bitcoin', categoria: 'Criptomoedas' },
  { codigo: 'ETH', nome: 'Ethereum', categoria: 'Criptomoedas' },
]
const CHAVES = {
  recentes: 'carteira-financeira-watchlist',
  periodo: 'carteira-financeira-periodo',
  ultimo: 'capitalsync-ultimo-ativo',
  consulta: 'capitalsync-ultima-consulta',
  tema: 'capitalsync-tema',
}
const parado = matchMedia('(prefers-reduced-motion: reduce)').matches
const API = import.meta.env.VITE_API_URL ?? ''

// O endereço guarda o ativo e o período, para um link abrir a mesma tela.
const endereco = new URLSearchParams(location.search)
const codigoInicial = () => endereco.get('ativo')?.trim().toUpperCase().slice(0, 12) || lerTexto(CHAVES.ultimo) || 'PETR4'
const periodoInicial = () => {
  const p = Number(endereco.get('periodo') ?? lerTexto(CHAVES.periodo) ?? 30)
  return PERIODOS.includes(p) ? p : 30
}

function ler<T>(chave: string, padrao: T): T {
  try {
    const v = localStorage.getItem(chave)
    return v ? (JSON.parse(v) as T) : padrao
  } catch {
    return padrao
  }
}
function lerTexto(chave: string) {
  try {
    return localStorage.getItem(chave)
  } catch {
    return null
  }
}
function gravar(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor)
  } catch {
    /* modo anônimo: nada fica guardado */
  }
}

const incluir = (lista: Ativo[], novo: Ativo) => [novo, ...lista.filter((a) => a.codigo !== novo.codigo)].slice(0, 8)

function trajetoDe(c: Consulta): Trajeto {
  const etapas = c.rastro?.length ? c.rastro : [{ fonte: c.ativo.origemConsulta.split(' /')[0], resultado: 'ok' as const, duracaoMs: c.duracaoMs ?? 300 }]
  const fontes = [...new Set(etapas.map((e) => e.fonte))]
  const paradas: Trajeto['paradas'] = [
    { id: 'navegador', estado: 'passou', espera: 0.1 },
    { id: 'api', estado: 'passou', espera: 0.1 },
    { id: 'cache', estado: c.doCache ? 'ok' : 'passou', espera: 0.25 },
    { id: 'api', estado: 'passou', espera: 0.05 },
  ]
  if (!c.doCache) {
    for (const e of etapas) {
      // A pausa em cada fonte acompanha o tempo real que ela levou.
      paradas.push({ id: e.fonte, estado: e.resultado === 'ok' ? 'ok' : 'falhou', espera: Math.min(1.2, Math.max(0.15, e.duracaoMs / 1000)) })
      paradas.push({ id: 'api', estado: 'passou', espera: 0.05 })
    }
  }
  paradas.push({ id: 'navegador', estado: 'ok', espera: 0 })
  return { fontes, paradas }
}

const RESULTADO = { ok: 'respondeu', 'nao-encontrado': 'não tem esse ativo', indisponivel: 'recusou', falhou: 'falhou' }

export default function App() {
  const [periodo, setPeriodo] = useState(periodoInicial)
  const [consulta, setConsulta] = useState<Consulta>(() => ler(CHAVES.consulta, amostra as Consulta))
  const [aoVivo, setAoVivo] = useState(false)
  const [carregando, setCarregando] = useState<string | null>(null)
  const [segundos, setSegundos] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [recentes, setRecentes] = useState<Ativo[]>(() => ler<Ativo[]>(CHAVES.recentes, []).filter((a) => a?.codigo).slice(0, 8))
  const [errosLote, setErrosLote] = useState<Lote['erros']>([])
  const [atalhos, setAtalhos] = useState(ATALHOS)
  const [fontes, setFontes] = useState('brapi, Twelve Data, CoinGecko e Alpha Vantage')
  const [vagas, setVagas] = useState<(string | null)[] | null>(null)
  const [series, setSeries] = useState<Consulta[]>([])
  const [querComparar, setQuerComparar] = useState(false)
  const [erroComparar, setErroComparar] = useState<string | null>(null)
  const [vista, setVista] = useState<'3d' | 'linha'>('3d')
  const [sem3d, setSem3d] = useState(false)
  const [apontado, setApontado] = useState<number | null>(null)
  const [capitulo, setCapitulo] = useState(0)
  const [tema, setTema] = useState(document.documentElement.dataset.theme ?? 'light')
  const [palco, setPalco] = useState<Palco | null>(null)

  const canvas = useRef<HTMLCanvasElement>(null)
  const capitulos = useRef<HTMLElement>(null)
  const palcoRef = useRef<Palco | null>(null)
  const pedido = useRef(0)

  const ativo = consulta.ativo
  const historico = consulta.historico
  const periodoInfo = resumo(historico)
  const em3d = vista === '3d' && !sem3d
  const lista = vagas ?? [ativo.codigo, ...PADRAO_COMPARAR.filter((c) => c !== ativo.codigo)].slice(0, 3)
  const chaveLista = lista.join(',')

  const carregar = useCallback(async (codigo: string, dias: number) => {
    const meu = ++pedido.current
    setCarregando(codigo)
    setSegundos(0)
    setErro(null)
    try {
      const nova = await consultar(codigo, dias)
      if (meu !== pedido.current) return false
      setConsulta(nova)
      setAoVivo(true)
      setApontado(null)
      setRecentes((r) => incluir(r, nova.ativo))
      gravar(CHAVES.ultimo, nova.ativo.codigo)
      history.replaceState(null, '', `?ativo=${encodeURIComponent(nova.ativo.codigo)}&periodo=${dias}${location.hash}`)
      gravar(CHAVES.consulta, JSON.stringify(nova))
      return true
    } catch (e) {
      if (meu === pedido.current) setErro((e as Error).message)
      return false
    } finally {
      if (meu === pedido.current) setCarregando(null)
    }
  }, [])

  // Primeira consulta. A tela já mostra os dados guardados enquanto o servidor acorda.
  useEffect(() => {
    queueMicrotask(() => void carregar(codigoInicial(), periodoInicial()))
    pedir<Sugestao[]>('/api/ativos/sugestoes').then((s) => s.length && setAtalhos(s)).catch(() => {})
    pedir<{ provedor?: string }>('/api/inicio/status').then((s) => s.provedor && setFontes(s.provedor)).catch(() => {})
  }, [carregar])

  useEffect(() => {
    if (!carregando) return
    const relogio = setInterval(() => setSegundos((s) => s + 1), 1000)
    return () => clearInterval(relogio)
  }, [carregando])

  useEffect(() => gravar(CHAVES.recentes, JSON.stringify(recentes)), [recentes])
  useEffect(() => gravar(CHAVES.periodo, String(periodo)), [periodo])
  useEffect(() => {
    document.title = `${ativo.codigo} ${moeda(ativo.precoAtual, ativo.moeda)} · CapitalSync`
  }, [ativo])

  // O 3D é carregado à parte, para a página abrir rápido.
  useEffect(() => {
    let cancelado = false
    let criado: Palco | null = null
    void import('./tres/palco.ts')
      .then(({ Palco }) => {
        if (cancelado || !canvas.current) return
        criado = new Palco(canvas.current, parado)
        criado.aoApontar = setApontado
        palcoRef.current = criado
        setPalco(criado)
      })
      .catch(() => setSem3d(true))
    return () => {
      cancelado = true
      palcoRef.current = null
      criado?.destruir()
    }
  }, [])

  useEffect(() => {
    if (!palco) return
    const estilo = getComputedStyle(document.documentElement)
    const cor = (nome: string) => estilo.getPropertyValue(nome).trim()
    palco.definirCores({ alta: cor('--alta'), baixa: cor('--baixa'), tinta: cor('--tinta'), gravura: cor('--gravura'), destaque: cor('--destaque'), moeda: cor('--moeda') })
  }, [palco, tema])

  useEffect(() => {
    palco?.definirVelas(vista === '3d' ? velas(historico) : [])
  }, [palco, historico, vista])

  useEffect(() => {
    if (!querComparar) return
    let vale = true
    const codigos = chaveLista.split(',').filter(Boolean)
    void Promise.allSettled(codigos.map((c) => consultar(c, periodo))).then((r) => {
      if (!vale) return
      setSeries(r.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])))
      const falhas = r.flatMap((x, i) => (x.status === 'rejected' ? [`${codigos[i]}: ${(x.reason as Error).message}`] : []))
      setErroComparar(falhas.join(' ') || null)
    })
    return () => {
      vale = false
    }
  }, [querComparar, chaveLista, periodo])

  const comparacao = useMemo(() => {
    const r = comparar(series.map((s) => ({ codigo: s.ativo.codigo, historico: s.historico })))
    return r.series.map((s) => ({ ...s, vaga: chaveLista.split(',').indexOf(s.codigo), final: s.valores.at(-1) ?? 0 })).filter((s) => s.vaga >= 0)
  }, [series, chaveLista])

  useEffect(() => {
    if (!palco) return
    const estilo = getComputedStyle(document.documentElement)
    palco.definirSeries(comparacao.map((s) => ({ valores: s.valores, cor: estilo.getPropertyValue(`--s${s.vaga + 1}`).trim() })))
  }, [palco, comparacao, tema])

  const trajeto = useMemo(() => trajetoDe(consulta), [consulta])
  useEffect(() => palco?.definirTrajeto(trajeto), [palco, trajeto])

  useGSAP(() => {
    ScrollTrigger.create({
      trigger: capitulos.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (s) => {
        palcoRef.current?.definirCapitulo(s.progress * 2)
        setCapitulo(Math.round(s.progress * 2))
        if (s.progress > 0.08) setQuerComparar(true)
      },
    })
  })
  useEffect(() => {
    // Se a página abrir já no meio (voltar no navegador), o palco acompanha.
    if (!palco) return
    const s = ScrollTrigger.getAll()[0]
    if (s) palco.definirCapitulo(s.progress * 2)
  }, [palco])

  const rotulo = useCallback((id: string) => (el: HTMLElement | null) => palco?.registrarRotulo(id, el), [palco])

  const trocarPeriodo = async (dias: number) => {
    if (dias === periodo) return
    const antes = periodo
    setPeriodo(dias)
    if (!(await carregar(ativo.codigo, dias))) setPeriodo(antes)
  }

  const verAtivo = (codigo: string) => {
    void carregar(codigo, periodo)
    window.scrollTo({ top: 0, behavior: parado ? 'auto' : 'smooth' })
  }

  const buscar = async (codigos: string[]) => {
    setErrosLote([])
    if (codigos.length === 1) return verAtivo(codigos[0])
    setVagas([codigos[0] ?? null, codigos[1] ?? null, codigos[2] ?? null])
    setQuerComparar(true)
    document.getElementById('comparar')?.scrollIntoView({ behavior: parado ? 'auto' : 'smooth' })
    try {
      const lote = await pedir<Lote>(`/api/ativos/multiplas?ativos=${encodeURIComponent(codigos.join(','))}`)
      setErrosLote(lote.erros)
      setRecentes((r) => lote.ativos.reduce(incluir, r))
      if (lote.ativos[0]) await carregar(lote.ativos[0].codigo, periodo)
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const alternarComparado = (codigo: string) => {
    const atual = [lista[0] ?? null, lista[1] ?? null, lista[2] ?? null]
    const em = atual.indexOf(codigo)
    // A vaga guarda a cor: tirar um ativo não repinta os outros.
    if (em >= 0) atual[em] = null
    else {
      const livre = atual.indexOf(null)
      if (livre < 0) return
      atual[livre] = codigo
    }
    setVagas(atual)
    setQuerComparar(true)
  }

  const alternarTema = () => {
    const novo = tema === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = novo
    gravar(CHAVES.tema, novo)
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = novo === 'dark' ? '#0b1512' : '#f4f6f2'
    setTema(novo)
  }

  const teclarPalco = (e: KeyboardEvent) => {
    const total = historico.length
    const passo = { ArrowLeft: -1, ArrowRight: 1, Home: -total, End: total }[e.key]
    if (passo === undefined || total === 0) return
    e.preventDefault()
    palco?.apontar(Math.min(total - 1, Math.max(0, (apontado ?? total - 1) + passo)))
  }

  const candidatos = [...new Set([...lista.filter((c): c is string => !!c), ...atalhos.map((a) => a.codigo), ...recentes.map((r) => r.codigo)])].slice(0, 10)
  const marcado = apontado !== null ? historico[apontado] : undefined
  const descricao = periodoInfo
    ? `Gráfico de ${ativo.codigo} em ${periodo} dias: variação de ${porcento(periodoInfo.variacao)}, entre ${moeda(periodoInfo.minima, ativo.moeda)} e ${moeda(periodoInfo.maxima, ativo.moeda)}. Use as setas para percorrer os dias.`
    : 'Gráfico sem histórico.'

  const seletorPeriodo = (
    <div className="segmentos" role="group" aria-label="Período">
      {PERIODOS.map((p) => (
        <button key={p} type="button" aria-pressed={p === periodo} onClick={() => void trocarPeriodo(p)}>{p} dias</button>
      ))}
    </div>
  )

  return (
    <>
      <a className="pular" href="#detalhes">Ir para os detalhes</a>
      <header className="topo">
        <a className="marca" href="#cotacao" aria-label="CapitalSync, início">
          <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="12" cy="16" r="9" /><circle cx="20" cy="16" r="9" /></svg>
          <span translate="no">CapitalSync</span>
        </a>
        <Busca aoBuscar={(c) => void buscar(c)} />
        <button className="tema" type="button" onClick={alternarTema} aria-label={tema === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}>
          {tema === 'dark'
            ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></svg>
            : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>}
        </button>
      </header>

      <canvas
        ref={canvas}
        className={`palco ${sem3d ? 'oculto' : ''}`}
        tabIndex={capitulo === 0 && em3d ? 0 : -1}
        role="img"
        aria-label={descricao}
        onKeyDown={teclarPalco}
        onBlur={() => palco?.apontar(null)}
      />
      <div className="rotulos" aria-hidden="true">
        {em3d && marcado && (
          <div className="rotulo balao-3d" ref={rotulo('dica:0')}>
            <span>{diaLongo(marcado.data)}</span>
            <strong>{moeda(marcado.fechamento, ativo.moeda)}</strong>
            <small>abriu {moeda(marcado.abertura, ativo.moeda)} · de {moeda(marcado.minima, ativo.moeda)} a {moeda(marcado.maxima, ativo.moeda)}</small>
          </div>
        )}
        {comparacao.length > 0 && <div className="rotulo zero" ref={rotulo('zero')}>0%</div>}
        {comparacao.map((s, i) => (
          <div key={s.codigo} className="rotulo ponta" ref={rotulo(`fita:${i}`)}>
            <i style={{ background: `var(--s${s.vaga + 1})` }} />
            {s.codigo} {porcento(s.final)}
          </div>
        ))}
        {['navegador', 'api', 'cache', ...trajeto.fontes].map((id) => {
          const etapa = consulta.rastro?.find((e) => e.fonte === id)
          const [titulo, nota] =
            id === 'navegador' ? ['Seu navegador', 'React']
            : id === 'api' ? ['API em C#', 'ASP.NET Core']
            : id === 'cache' ? ['Cache', consulta.doCache ? 'já estava aqui' : 'guarda por 5 min']
            : [id, consulta.doCache ? 'não foi preciso' : etapa ? `${RESULTADO[etapa.resultado]} em ${etapa.duracaoMs} ms` : 'respondeu']
          return (
            <div key={id} className="rotulo no" ref={rotulo(`no:${id}`)}>
              <strong>{titulo}</strong>
              <span>{nota}</span>
            </div>
          )
        })}
      </div>

      <div className="avisos" aria-live="polite">
        {carregando && (
          <p className="aviso">
            <span className="giro" />
            {segundos >= 3 ? `Acordando o servidor gratuito… ${segundos} s` : `Carregando ${carregando}…`}
            {!aoVivo && ` Os números na tela são de ${dataHora(ativo.ultimaAtualizacaoUtc)}.`}
          </p>
        )}
        {erro && <p className="aviso erro" role="alert">{erro} <button type="button" onClick={() => setErro(null)}>Fechar</button></p>}
      </div>

      <main ref={capitulos}>
        <section id="cotacao" className="capitulo" aria-labelledby="nome-ativo">
          <div className="titulo">
            <p className="codigo"><b translate="no">{ativo.codigo}</b> {ativo.mercado}</p>
            <h1 id="nome-ativo">{ativo.nomeAtivo}</h1>
            <Preco texto={moeda(ativo.precoAtual, ativo.moeda)} />
            <p className={`variacao ${sentido(ativo.variacaoPercentual)}`}>
              {Number(ativo.variacaoPercentual) > 0 ? '▲' : Number(ativo.variacaoPercentual) < 0 ? '▼' : ''} {porcento(ativo.variacaoPercentual)} ({Number(ativo.variacaoAbsoluta) > 0 ? '+' : ''}{moeda(ativo.variacaoAbsoluta, ativo.moeda)}) no dia
            </p>
          </div>

          {!em3d && (
            <Linha pontos={historico} codigoMoeda={ativo.moeda} apontado={apontado} aoApontar={setApontado} rotulo={descricao} />
          )}

          <div className="controles">
            {periodoInfo && (
              <dl className="periodo">
                <div><dt>Máxima</dt><dd>{moeda(periodoInfo.maxima, ativo.moeda)}</dd></div>
                <div><dt>Mínima</dt><dd>{moeda(periodoInfo.minima, ativo.moeda)}</dd></div>
                <div><dt>No período</dt><dd className={sentido(periodoInfo.variacao)}>{porcento(periodoInfo.variacao)}</dd></div>
              </dl>
            )}
            <div className="fileira">
              {seletorPeriodo}
              {!sem3d && (
                <div className="segmentos" role="group" aria-label="Tipo de gráfico">
                  <button type="button" aria-pressed={vista === '3d'} onClick={() => setVista('3d')}>3D</button>
                  <button type="button" aria-pressed={vista === 'linha'} onClick={() => setVista('linha')}>Linha</button>
                </div>
              )}
            </div>
            <nav className="fichas" aria-label="Atalhos">
              {atalhos.map((a) => (
                <button key={a.codigo} type="button" aria-current={a.codigo === ativo.codigo || undefined} onClick={() => verAtivo(a.codigo)}>
                  <b translate="no">{a.codigo}</b> {a.nome}
                </button>
              ))}
            </nav>
          </div>
        </section>

        <section id="comparar" className="capitulo" aria-labelledby="titulo-comparar">
          <div className="titulo">
            <h2 id="titulo-comparar">Quem rendeu mais em {periodo} dias</h2>
            <p>Todos partem do zero no primeiro dia. Escolha até três.</p>
            <ul className="placar">
              {lista.map((c, vaga) => {
                if (!c) return null
                const s = comparacao.find((x) => x.codigo === c)
                return (
                  <li key={c}>
                    <i style={{ background: `var(--s${vaga + 1})` }} />
                    <b translate="no">{c}</b>
                    <span className={s ? sentido(s.final) : ''}>{s ? porcento(s.final) : '…'}</span>
                  </li>
                )
              })}
            </ul>
            {erroComparar && <p className="falha" role="alert">{erroComparar}</p>}
            {sem3d && comparacao.length === 0 && <p>Carregando a comparação…</p>}
          </div>
          <div className="controles">
            {seletorPeriodo}
            <div className="fichas" role="group" aria-label="Ativos comparados">
              {candidatos.map((c) => {
                const dentro = lista.includes(c)
                return (
                  <button key={c} type="button" aria-pressed={dentro} disabled={!dentro && lista.filter(Boolean).length >= 3} onClick={() => alternarComparado(c)}>
                    <b translate="no">{c}</b>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <section id="caminho" className="capitulo" aria-labelledby="titulo-caminho">
          <div className="titulo">
            <h2 id="titulo-caminho">De onde vem esse número</h2>
            <p>O navegador pergunta à API que escrevi em C#. Ela olha o cache e, se precisar, pergunta às fontes de dados, uma reserva da outra.</p>
          </div>
          <div className="controles">
            <ol className={sem3d ? 'passos' : 'sr-only'}>
              <li>O navegador pede {ativo.codigo} à API.</li>
              <li>{consulta.doCache ? 'A resposta já estava no cache.' : 'O cache não tinha a resposta.'}</li>
              {!consulta.doCache && consulta.rastro?.map((e) => <li key={e.fonte}>{e.fonte} {RESULTADO[e.resultado]} em {e.duracaoMs} ms.</li>)}
            </ol>
            <p className="tempo">
              {consulta.duracaoMs !== undefined
                ? <>O servidor respondeu <b translate="no">{ativo.codigo}</b> em <b>{consulta.duracaoMs < 1 ? 'menos de 1' : consulta.duracaoMs} ms</b>{consulta.doCache ? ', direto do cache' : ''}.</>
                : <>Fonte desta consulta: {ativo.origemConsulta}.</>}
            </p>
            <div className="fileira">
              <button type="button" className="principal" disabled={!!carregando} onClick={() => void carregar(ativo.codigo, periodo)}>Consultar de novo</button>
              {!sem3d && <button type="button" className="secundario" onClick={() => palco?.repetirCaminho()}>Repetir animação</button>}
            </div>
          </div>
        </section>
      </main>

      <div id="detalhes" className="depois">
        <section aria-labelledby="titulo-dia">
          <h2 id="titulo-dia">O dia de {ativo.codigo}</h2>
          <dl className="dia">
            <div><dt>Abertura</dt><dd>{moeda(ativo.abertura, ativo.moeda)}</dd></div>
            <div><dt>Máxima do dia</dt><dd>{moeda(ativo.maximaDia, ativo.moeda)}</dd></div>
            <div><dt>Mínima do dia</dt><dd>{moeda(ativo.minimaDia, ativo.moeda)}</dd></div>
            <div><dt>Fechamento anterior</dt><dd>{moeda(ativo.fechamentoAnterior, ativo.moeda)}</dd></div>
            <div><dt>Volume</dt><dd>{ativo.volume ? compacto(ativo.volume) : '—'}</dd></div>
          </dl>
          <p className="fonte">Fonte: {ativo.origemConsulta}. Atualizado em {dataHora(ativo.ultimaAtualizacaoUtc)}.</p>
        </section>

        <section aria-labelledby="titulo-recentes">
          <h2 id="titulo-recentes">Consultas recentes</h2>
          {recentes.length === 0 && <p className="fonte">Os ativos que você consultar aparecem aqui.</p>}
          <ul className="recentes">
            {recentes.map((r) => (
              <li key={r.codigo}>
                <button type="button" aria-current={r.codigo === ativo.codigo || undefined} onClick={() => verAtivo(r.codigo)}>
                  <b translate="no">{r.codigo}</b>
                  <span className="nome">{r.nomeAtivo}</span>
                  <span>{moeda(r.precoAtual, r.moeda)}</span>
                  <span className={sentido(r.variacaoPercentual)}>{porcento(r.variacaoPercentual)}</span>
                </button>
              </li>
            ))}
          </ul>
          {errosLote.map((e) => <p key={e.codigo} className="falha"><b>{e.codigo}</b>: {e.mensagem}</p>)}
          <p className="fonte">
            Para comparar vários de uma vez, digite os códigos separados por vírgula, como{' '}
            <button type="button" className="ligacao" onClick={() => void buscar(PADRAO_COMPARAR)}>PETR4, VALE3, BTC</button>.
          </p>
        </section>

        <footer>
          <p>Cotações de {fontes}, com atraso. Não é recomendação de investimento.</p>
          <p>
            <a href="https://github.com/Vinicius-Calegari/CapitalSync" target="_blank" rel="noopener">Código no GitHub</a>
            <a href={`${API}/api/inicio/status`} target="_blank" rel="noopener">Status da API</a>
          </p>
        </footer>
      </div>
    </>
  )
}
