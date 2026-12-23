namespace CarteiraFinanceira.Api.Models;

public class ConsultaAtivoDetalhadaResponse
{
    public AtivoFinanceiroResponse Ativo { get; set; } = new();
    public string Intervalo { get; set; } = "1day";
    public int PeriodoDias { get; set; }
    public List<PontoHistoricoResponse> Historico { get; set; } = [];

    /// <summary>Sources tried for this answer, in order. Names and timings only: never URLs or provider texts.</summary>
    public List<EtapaConsultaResponse> Rastro { get; set; } = [];

    /// <summary>True when the answer came from the 5 minute memory cache.</summary>
    public bool DoCache { get; set; }

    /// <summary>Time the server took to answer this request.</summary>
    public int DuracaoMs { get; set; }
}

/// <param name="Fonte">Provider name.</param>
/// <param name="Resultado">"ok", "nao-encontrado", "indisponivel" or "falhou".</param>
public record EtapaConsultaResponse(string Fonte, string Resultado, int DuracaoMs);

public class PontoHistoricoResponse
{
    public DateTimeOffset Data { get; set; }
    public decimal Abertura { get; set; }
    public decimal Fechamento { get; set; }
    public decimal Maxima { get; set; }
    public decimal Minima { get; set; }
    public long Volume { get; set; }
}
