/** O preço como um placar: cada algarismo rola até o novo valor. */
export function Preco({ texto }: { texto: string }) {
  const letras = [...texto]
  return (
    <strong className="preco">
      <span className="sr-only">{texto}</span>
      <span aria-hidden="true">
        {letras.map((letra, i) => {
          // A chave conta da direita, para os centavos continuarem sendo os centavos.
          const chave = letras.length - i
          return /\d/.test(letra) ? (
            <span key={chave} className="casa">
              <span className="rolo" style={{ transform: `translateY(${-Number(letra)}em)`, transitionDelay: `${i * 25}ms` }}>
                {'0123456789'.split('').map((d) => <span key={d}>{d}</span>)}
              </span>
            </span>
          ) : (
            <span key={chave} className="sinal">{/\s/.test(letra) ? '\u00a0' : letra}</span>
          )
        })}
      </span>
    </strong>
  )
}
