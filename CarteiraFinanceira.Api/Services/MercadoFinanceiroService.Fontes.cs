using System.Globalization;
using System.Net;
using System.Text.Json;
using CarteiraFinanceira.Api.Models;
using CarteiraFinanceira.Api.Models.Api;
using Microsoft.Extensions.Caching.Memory;

namespace CarteiraFinanceira.Api.Services;

/// <summary>
/// Primary sources outside the B3. Alpha Vantage's free plan (25 calls a day,
/// also counted per IP on shared hosting) ran out too fast, so:
/// - cryptocurrencies come from CoinGecko, free and without a key;
/// - US stocks come from Twelve Data (800 calls a day on the free key).
/// Alpha Vantage stays as the fallback for both.
/// </summary>
public partial class MercadoFinanceiroService
{
    private static readonly Dictionary<string, (string Id, string Nome)> CoinGeckoIds = new(StringComparer.OrdinalIgnoreCase)
    {
        ["BTC"] = ("bitcoin", "Bitcoin"), ["ETH"] = ("ethereum", "Ethereum"), ["SOL"] = ("solana", "Solana"),
        ["XRP"] = ("ripple", "XRP"), ["ADA"] = ("cardano", "Cardano"), ["DOGE"] = ("dogecoin", "Dogecoin"),
        ["AVAX"] = ("avalanche-2", "Avalanche"), ["DOT"] = ("polkadot", "Polkadot"),
        ["LINK"] = ("chainlink", "Chainlink"), ["LTC"] = ("litecoin", "Litecoin")
    };

    private async Task<ConsultaAtivoDetalhadaResponse> ConsultarCriptoCoinGeckoAsync(string ativo, int periodoDias)
    {
        if (!CoinGeckoIds.TryGetValue(ativo, out var moeda))
            throw new KeyNotFoundException($"A criptomoeda '{ativo}' nao foi encontrada.");

        // Daily closes for the period (+1 day so the first day has a previous close).
        var chart = await GetJsonAsync(
            $"https://api.coingecko.com/api/v3/coins/{moeda.Id}/market_chart?vs_currency=usd&days={periodoDias + 1}&interval=daily",
            "CoinGecko");
        var precos = LerPares(chart, "prices");
        // The last point is "now", on the same date as the last daily point: keep the latest per day.
        var volumes = LerPares(chart, "total_volumes").GroupBy(p => p.Data.Date).ToDictionary(g => g.Key, g => g.OrderBy(p => p.Data).Last().Valor);
        if (precos.Count < 2) throw new KeyNotFoundException($"A criptomoeda '{ativo}' nao possui dados disponiveis.");

        // CoinGecko's last point is "now"; keep one point per day, the latest of each.
        var diarios = precos.GroupBy(p => p.Data.Date).Select(g => g.OrderBy(p => p.Data).Last()).OrderBy(p => p.Data).ToList();
        var historico = new List<PontoHistoricoResponse>();
        for (var i = 1; i < diarios.Count; i++)
        {
            var anterior = diarios[i - 1].Valor;
            var atual = diarios[i].Valor;
            historico.Add(new PontoHistoricoResponse
            {
                Data = diarios[i].Data,
                Abertura = anterior,
                Fechamento = atual,
                Maxima = Math.Max(anterior, atual),
                Minima = Math.Min(anterior, atual),
                Volume = volumes.TryGetValue(diarios[i].Data.Date, out var v) ? (long)Math.Min(v, long.MaxValue) : 0
            });
        }
        historico = historico.TakeLast(periodoDias).ToList();

        // Today's open/high/low from 30-minute candles of the last 24 hours.
        decimal abertura = historico[^1].Abertura, maxima = historico[^1].Maxima, minima = historico[^1].Minima;
        try
        {
            // Cached apart from the period, so switching 7/30/90 days costs one call, not two.
            var velas = await _memoryCache.GetOrCreateAsync($"coingecko-ohlc:{moeda.Id}", e =>
            {
                e.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10);
                return GetJsonAsync($"https://api.coingecko.com/api/v3/coins/{moeda.Id}/ohlc?vs_currency=usd&days=1", "CoinGecko");
            });
            var lista = velas.EnumerateArray().Select(v => v.EnumerateArray().Select(x => x.GetDecimal()).ToArray()).Where(v => v.Length >= 5).ToList();
            if (lista.Count > 0)
            {
                abertura = lista[0][1];
                maxima = lista.Max(v => v[2]);
                minima = lista.Min(v => v[3]);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or InvalidOperationException or JsonException or FormatException)
        {
            /* the daily points above still describe the day */
        }

        var precoAtual = historico[^1].Fechamento;
        var fechamentoAnterior = historico.Count > 1 ? historico[^2].Fechamento : historico[^1].Abertura;
        var variacao = precoAtual - fechamentoAnterior;
        return new ConsultaAtivoDetalhadaResponse
        {
            Ativo = new AtivoFinanceiroResponse
            {
                Codigo = ativo.ToUpperInvariant(),
                NomeAtivo = moeda.Nome,
                TipoAtivo = "Criptomoeda",
                Mercado = "Cripto",
                PrecoAtual = decimal.Round(precoAtual, 2),
                VariacaoAbsoluta = decimal.Round(variacao, 2),
                VariacaoPercentual = fechamentoAnterior == 0 ? 0 : decimal.Round(variacao / fechamentoAnterior * 100m, 2),
                Moeda = "USD",
                Abertura = decimal.Round(abertura, 2),
                MaximaDia = decimal.Round(maxima, 2),
                MinimaDia = decimal.Round(minima, 2),
                FechamentoAnterior = decimal.Round(fechamentoAnterior, 2),
                Volume = historico[^1].Volume,
                StatusMercado = "Negociada 24 horas",
                OrigemConsulta = "CoinGecko",
                UltimaAtualizacaoUtc = precos[^1].Data
            },
            PeriodoDias = periodoDias,
            Historico = historico
        };
    }

    /// <summary>US stocks ("AAPL") or, with <paramref name="cripto"/>, a coin quoted in dollars ("BTC/USD").</summary>
    private async Task<ConsultaAtivoDetalhadaResponse> ConsultarAcaoTwelveDataAsync(string ativo, int periodoDias, bool cripto = false)
    {
        if (_twelveDataApiKey is null) throw new InvalidOperationException("Twelve Data nao configurada.");
        var simbolo = Uri.EscapeDataString(cripto ? $"{ativo}/USD" : ativo);
        var chave = Uri.EscapeDataString(_twelveDataApiKey);

        var cotacao = JsonSerializer.Deserialize<TwelveDataQuoteResponse>(
            await GetTwelveDataAsync($"https://api.twelvedata.com/quote?symbol={simbolo}&apikey={chave}"), JsonOptions)!;
        var serie = JsonSerializer.Deserialize<TwelveDataTimeSeriesResponse>(
            await GetTwelveDataAsync($"https://api.twelvedata.com/time_series?symbol={simbolo}&interval=1day&outputsize={periodoDias}&apikey={chave}"), JsonOptions)!;

        var historico = serie.Values
            .Select(v => new PontoHistoricoResponse
            {
                Data = ParseDateOrUtcNow(v.DateTime),
                Abertura = Numero(v.Open),
                Fechamento = Numero(v.Close),
                Maxima = Numero(v.High),
                Minima = Numero(v.Low),
                Volume = (long)Numero(v.Volume)
            })
            .Where(p => p.Fechamento > 0)
            .OrderBy(p => p.Data)
            .ToList();
        if (historico.Count == 0) throw new KeyNotFoundException($"O ativo '{ativo}' nao possui dados disponiveis.");

        return new ConsultaAtivoDetalhadaResponse
        {
            Ativo = new AtivoFinanceiroResponse
            {
                Codigo = cripto ? ativo.ToUpperInvariant() : PrimeiroNaoVazio(cotacao.Symbol, ativo).ToUpperInvariant(),
                NomeAtivo = cripto && CoinGeckoIds.TryGetValue(ativo, out var moeda) ? moeda.Nome : PrimeiroNaoVazio(cotacao.Name, ResolverNomeConhecido(ativo)),
                TipoAtivo = cripto ? "Criptomoeda" : "Acao",
                Mercado = cripto ? "Cripto" : PrimeiroNaoVazio(cotacao.Exchange, "EUA"),
                PrecoAtual = Numero(cotacao.Close),
                VariacaoAbsoluta = decimal.Round(Numero(cotacao.Change), 2),
                VariacaoPercentual = decimal.Round(Numero(cotacao.PercentChange), 2),
                Moeda = PrimeiroNaoVazio(cotacao.Currency, "USD"),
                Abertura = Numero(cotacao.Open),
                MaximaDia = Numero(cotacao.High),
                MinimaDia = Numero(cotacao.Low),
                FechamentoAnterior = Numero(cotacao.PreviousClose),
                Volume = (long)Numero(cotacao.Volume),
                StatusMercado = cripto ? "Negociada 24 horas" : cotacao.IsMarketOpen == true ? "Mercado aberto" : "Mercado fechado",
                OrigemConsulta = "Twelve Data",
                UltimaAtualizacaoUtc = ParseDateOrUtcNow(cotacao.DateTime)
            },
            PeriodoDias = periodoDias,
            Historico = historico
        };
    }

    /// <summary>Twelve Data answers errors as JSON with a "code"; the key never goes into a message.</summary>
    private async Task<string> GetTwelveDataAsync(string url)
    {
        using var response = await _httpClient.GetAsync(url);
        var json = await response.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(json);
        var raiz = doc.RootElement;
        if (raiz.ValueKind == JsonValueKind.Object && raiz.TryGetProperty("status", out var status) && status.GetString() == "error")
        {
            var codigo = raiz.TryGetProperty("code", out var c) && c.TryGetInt32(out var n) ? n : (int)response.StatusCode;
            throw codigo switch
            {
                401 or 403 => new ProvedorIndisponivelException("A chave da Twelve Data não está configurada ou é inválida. Ações internacionais ficam indisponíveis até isso ser corrigido."),
                429 => new ProvedorIndisponivelException("O limite de consultas da Twelve Data foi atingido. Tente de novo em alguns minutos; ações da B3 continuam disponíveis."),
                _ => new KeyNotFoundException("Ativo nao encontrado na Twelve Data.")
            };
        }
        if (!response.IsSuccessStatusCode) throw new HttpRequestException($"Falha ao consultar a Twelve Data. Status HTTP: {(int)response.StatusCode}.");
        return json;
    }

    private async Task<JsonElement> GetJsonAsync(string url, string fonte)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        // Optional free "Demo" key: raises CoinGecko's per-minute limit on shared hosting.
        if (_coinGeckoApiKey is not null && url.Contains("coingecko.com", StringComparison.Ordinal))
            request.Headers.Add("x-cg-demo-api-key", _coinGeckoApiKey);
        using var response = await _httpClient.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
            throw new ProvedorIndisponivelException($"O limite de consultas da {fonte} foi atingido. Tente de novo em um minuto.");
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeyNotFoundException($"Ativo nao encontrado na {fonte}.");
        if (!response.IsSuccessStatusCode) throw new HttpRequestException($"Falha ao consultar a {fonte}. Status HTTP: {(int)response.StatusCode}.");
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement.Clone();
    }

    private static List<(DateTimeOffset Data, decimal Valor)> LerPares(JsonElement raiz, string propriedade) =>
        raiz.TryGetProperty(propriedade, out var lista) && lista.ValueKind == JsonValueKind.Array
            ? lista.EnumerateArray()
                .Select(p => (DateTimeOffset.FromUnixTimeMilliseconds((long)p[0].GetDouble()), p[1].GetDecimal()))
                .ToList()
            : [];

    private static decimal Numero(string? valor) =>
        decimal.TryParse(valor, NumberStyles.Any, CultureInfo.InvariantCulture, out var n) ? n : 0m;
}
