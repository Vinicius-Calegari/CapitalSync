using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using CarteiraFinanceira.Api.Models;
using Microsoft.Extensions.Caching.Memory;

namespace CarteiraFinanceira.Api.Services;

/// <summary>
/// Suggestions while the user types. B3 tickers and company names come from
/// brapi's free search; US stocks and cryptocurrencies come from a fixed list,
/// so typing never spends the Alpha Vantage daily quota.
/// </summary>
public class BuscaAtivosService(HttpClient httpClient, IMemoryCache cache, ILogger<BuscaAtivosService> logger)
{
    public const int Limite = 8;

    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    /// <summary>Assets the app can quote outside the B3, with names people search for.</summary>
    public static readonly IReadOnlyList<SugestaoAtivoResponse> Catalogo =
    [
        Internacional("AAPL", "Apple"), Internacional("MSFT", "Microsoft"), Internacional("GOOGL", "Alphabet (Google)"),
        Internacional("AMZN", "Amazon"), Internacional("NVDA", "Nvidia"), Internacional("META", "Meta (Facebook)"),
        Internacional("TSLA", "Tesla"), Internacional("NFLX", "Netflix"), Internacional("AMD", "AMD"),
        Internacional("INTC", "Intel"), Internacional("IBM", "IBM"), Internacional("ORCL", "Oracle"),
        Internacional("KO", "Coca-Cola"), Internacional("PEP", "PepsiCo"), Internacional("MCD", "McDonald's"),
        Internacional("DIS", "Disney"), Internacional("NKE", "Nike"), Internacional("V", "Visa"),
        Internacional("MA", "Mastercard"), Internacional("JPM", "JPMorgan Chase"), Internacional("BAC", "Bank of America"),
        Internacional("WMT", "Walmart"), Internacional("UBER", "Uber"), Internacional("SPOT", "Spotify"),
        Cripto("BTC", "Bitcoin"), Cripto("ETH", "Ethereum"), Cripto("SOL", "Solana"), Cripto("XRP", "XRP"),
        Cripto("ADA", "Cardano"), Cripto("DOGE", "Dogecoin"), Cripto("AVAX", "Avalanche"), Cripto("DOT", "Polkadot"),
        Cripto("LINK", "Chainlink"), Cripto("LTC", "Litecoin")
    ];

    public async Task<IReadOnlyList<SugestaoAtivoResponse>> BuscarAsync(string termo, CancellationToken ct = default)
    {
        var limpo = (termo ?? string.Empty).Trim();
        if (limpo.Length is 0 or > 40) return [];

        var chave = $"busca:{SemAcento(limpo).ToUpperInvariant()}";
        if (cache.TryGetValue(chave, out IReadOnlyList<SugestaoAtivoResponse>? salvo) && salvo is not null) return salvo;

        var doCatalogo = BuscarNoCatalogo(limpo);
        var daB3 = limpo.Length >= 2 ? await BuscarNaB3Async(limpo, ct) : [];

        // Exact ticker first, then the B3 (the app's home market), then the rest.
        var resultado = daB3.Concat(doCatalogo)
            .OrderBy(s => Relevancia(s, limpo))
            .ThenBy(PesoDoTipo)
            .ThenBy(s => s.Codigo.Length)
            .DistinctBy(s => s.Codigo, StringComparer.OrdinalIgnoreCase)
            .Take(Limite)
            .ToList();

        cache.Set(chave, (IReadOnlyList<SugestaoAtivoResponse>)resultado, TimeSpan.FromMinutes(10));
        return resultado;
    }

    /// <summary>Matches the fixed list by ticker prefix or by any word of the name, ignoring case and accents.</summary>
    public static IReadOnlyList<SugestaoAtivoResponse> BuscarNoCatalogo(string termo)
    {
        var alvo = SemAcento(termo.Trim()).ToUpperInvariant();
        if (alvo.Length == 0) return [];
        return Catalogo
            .Where(s => s.Codigo.StartsWith(alvo, StringComparison.OrdinalIgnoreCase)
                        || SemAcento(s.Nome).ToUpperInvariant().Contains(alvo))
            .OrderBy(s => Relevancia(s, termo))
            .ThenBy(s => s.Codigo.Length)
            .ToList();
    }

    // Stocks and coins before BDRs, and BDRs before funds: most people search for companies.
    private static int PesoDoTipo(SugestaoAtivoResponse s) =>
        s.Categoria.StartsWith("Fundo", StringComparison.Ordinal) ? 2
        : s.Categoria.StartsWith("BDR", StringComparison.Ordinal) ? 1
        : 0;

    private async Task<IReadOnlyList<SugestaoAtivoResponse>> BuscarNaB3Async(string termo, CancellationToken ct)
    {
        try
        {
            var url = $"https://brapi.dev/api/quote/list?search={Uri.EscapeDataString(termo)}&limit=12";
            using var resposta = await httpClient.GetAsync(url, ct);
            if (!resposta.IsSuccessStatusCode) return [];
            var dados = await resposta.Content.ReadFromJsonAsync<BrapiListaResponse>(Json, ct);
            return (dados?.Stocks ?? [])
                .Where(s => !string.IsNullOrWhiteSpace(s.Stock) && !s.Stock.EndsWith('F')) // "F" = fractional market duplicate
                .Select(s => new SugestaoAtivoResponse
                {
                    Codigo = s.Stock!.ToUpperInvariant(),
                    Nome = NomeLegivel(s.Name, s.Stock!),
                    Categoria = s.Type == "fund" ? "Fundo na B3" : s.Type == "bdr" ? "BDR na B3" : "Ação na B3",
                    Preco = s.Close,
                    Variacao = s.Change,
                    Moeda = "BRL"
                })
                .ToList();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            // Suggestions are a convenience: without brapi the fixed list still answers.
            logger.LogWarning("Busca na brapi falhou para '{Termo}': {Erro}", termo, ex.GetType().Name);
            return [];
        }
    }

    private static int Relevancia(SugestaoAtivoResponse s, string termo)
    {
        var alvo = SemAcento(termo.Trim()).ToUpperInvariant();
        if (s.Codigo.Equals(alvo, StringComparison.OrdinalIgnoreCase)) return 0;
        if (s.Codigo.StartsWith(alvo, StringComparison.OrdinalIgnoreCase)) return 1;
        if (SemAcento(s.Nome).ToUpperInvariant().StartsWith(alvo)) return 2;
        return 3;
    }

    /// <summary>"PETROLEO BRASILEIRO S.A. PETROBRAS" becomes "Petroleo Brasileiro S.A. Petrobras".</summary>
    private static string NomeLegivel(string? nome, string codigo)
    {
        if (string.IsNullOrWhiteSpace(nome) || nome.Equals(codigo, StringComparison.OrdinalIgnoreCase)) return codigo;
        // Some names arrive with broken encoding: drop replacement and control characters.
        nome = new string(nome.Where(c => c != '\uFFFD' && c != '\u00AD' && !char.IsControl(c) && !char.IsSurrogate(c)).ToArray());
        var palavras = nome.Trim().ToLowerInvariant().Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Length <= 2 && p is "de" or "da" or "do" or "e" ? p
                : p.Contains('.') ? p.ToUpperInvariant()
                : char.ToUpperInvariant(p[0]) + p[1..]);
        return string.Join(' ', palavras);
    }

    private static string SemAcento(string texto)
    {
        var normal = texto.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normal.Length);
        foreach (var c in normal)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    private static SugestaoAtivoResponse Internacional(string codigo, string nome) =>
        new() { Codigo = codigo, Nome = nome, Categoria = "Ação nos EUA" };

    private static SugestaoAtivoResponse Cripto(string codigo, string nome) =>
        new() { Codigo = codigo, Nome = nome, Categoria = "Criptomoeda" };

    private sealed class BrapiListaResponse
    {
        public List<BrapiItem>? Stocks { get; set; }
    }

    private sealed class BrapiItem
    {
        public string? Stock { get; set; }
        public string? Name { get; set; }
        public decimal? Close { get; set; }
        public decimal? Change { get; set; }
        public string? Type { get; set; }
    }
}
