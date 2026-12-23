import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { pedir, type Sugestao } from '../api.ts'
import { moeda, porcento, sentido } from '../formato.ts'

const cache = new Map<string, Sugestao[]>()

// Dobra acentos letra a letra, para as posições baterem com o texto original.
const dobrar = (v: string) => [...v].map((c) => c.normalize('NFD').charAt(0).toUpperCase()).join('')

function Destaque({ texto, termo }: { texto: string; termo: string }) {
  const em = dobrar(texto).indexOf(dobrar(termo))
  if (!termo || em < 0) return <>{texto}</>
  return <>{texto.slice(0, em)}<mark>{texto.slice(em, em + termo.length)}</mark>{texto.slice(em + termo.length)}</>
}

/** Busca com sugestões enquanto digita. Vários códigos separados por vírgula viram comparação. */
export function Busca({ aoBuscar }: { aoBuscar: (codigos: string[]) => void }) {
  const [texto, setTexto] = useState('')
  const [itens, setItens] = useState<Sugestao[] | null>(null)
  const [ativo, setAtivo] = useState(0)
  const campo = useRef<HTMLInputElement>(null)
  // Com "PETR4, VA" as sugestões são do último código.
  const termo = texto.split(',').at(-1)!.trim()
  const aberto = itens !== null && termo !== ''

  useEffect(() => {
    if (!termo || document.activeElement !== campo.current) return
    let vale = true
    const chave = termo.toUpperCase()
    const espera = setTimeout(async () => {
      let achados = cache.get(chave)
      if (!achados) {
        try {
          achados = await pedir<Sugestao[]>(`/api/ativos/buscar?termo=${encodeURIComponent(termo)}`, { insistirPorMs: 0 })
          cache.set(chave, achados)
        } catch {
          return
        }
      }
      if (vale) {
        setItens(achados)
        setAtivo(0)
      }
    }, 180)
    return () => {
      vale = false
      clearTimeout(espera)
    }
  }, [termo])

  const enviar = (codigos: string[]) => {
    setItens(null)
    setTexto('')
    campo.current?.blur()
    aoBuscar(codigos)
  }

  const escolher = (item: Sugestao) => {
    const partes = texto.split(',').map((p) => p.trim()).filter(Boolean)
    if (partes.length > 1) {
      // Montando uma lista: completa o último e deixa continuar digitando.
      partes[partes.length - 1] = item.codigo
      setTexto(`${partes.join(', ')}, `)
      setItens(null)
      campo.current?.focus()
    } else enviar([item.codigo])
  }

  const submeter = (e: FormEvent) => {
    e.preventDefault()
    const codigos = [...new Set(texto.split(',').map((p) => p.trim().toUpperCase()).filter(Boolean))]
    if (codigos.length) enviar(codigos)
    else campo.current?.focus()
  }

  const teclar = (e: KeyboardEvent) => {
    if (!aberto) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setItens(null)
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && itens.length) {
      e.preventDefault()
      setAtivo((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length)
    } else if (e.key === 'Enter' && itens[ativo]) {
      e.preventDefault()
      escolher(itens[ativo])
    }
  }

  return (
    <form className="busca" role="search" onSubmit={submeter}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
      <input
        ref={campo}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value)
          if (!e.target.value.split(',').at(-1)!.trim()) setItens(null)
        }}
        onKeyDown={teclar}
        onBlur={() => setItens(null)}
        name="ativo"
        aria-label="Buscar ativo"
        placeholder="Código ou empresa…"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        role="combobox"
        aria-expanded={aberto}
        aria-controls="sugestoes"
        aria-autocomplete="list"
        aria-activedescendant={aberto && itens[ativo] ? `sugestao-${ativo}` : undefined}
      />
      <button type="submit">Buscar</button>
      {aberto && (
        <ul id="sugestoes" className="sugestoes" role="listbox" aria-label="Sugestões" onMouseDown={(e) => e.preventDefault()}>
          {itens.length === 0 && (
            <li className="vazio" role="option" aria-disabled="true" aria-selected="false">
              Nenhum ativo para “{termo}”. Você ainda pode buscar pelo código exato.
            </li>
          )}
          {itens.map((item, i) => (
            <li key={item.codigo} id={`sugestao-${i}`} role="option" aria-selected={i === ativo} onClick={() => escolher(item)}>
              <b><Destaque texto={item.codigo} termo={termo} /></b>
              <span className="nome"><Destaque texto={item.nome} termo={termo} /></span>
              <span className="categoria">{item.categoria}</span>
              {item.preco != null && (
                <span className="cotacao">
                  {moeda(item.preco, item.moeda || 'BRL')}
                  {item.variacao != null && <small className={sentido(item.variacao)}>{porcento(item.variacao)}</small>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
