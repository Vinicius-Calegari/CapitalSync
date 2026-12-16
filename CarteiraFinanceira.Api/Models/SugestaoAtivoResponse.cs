namespace CarteiraFinanceira.Api.Models;

public class SugestaoAtivoResponse
{
    public string Codigo { get; set; } = string.Empty;
    public string Nome { get; set; } = string.Empty;
    public string Categoria { get; set; } = string.Empty;

    /// <summary>Last price, when the search source has it (B3 only).</summary>
    public decimal? Preco { get; set; }

    /// <summary>Day change in percent, when known.</summary>
    public decimal? Variacao { get; set; }

    public string? Moeda { get; set; }
}
