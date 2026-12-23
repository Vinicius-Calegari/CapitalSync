using CarteiraFinanceira.Api.Services;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using System.Net;
using System.Text;
using Xunit;

namespace CarteiraFinanceira.Api.Tests;

public class RastroTests
{
    private sealed class Falso(Func<string, (HttpStatusCode, string)> responder) : HttpMessageHandler
    {
        public int Chamadas { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Chamadas++;
            var (status, corpo) = responder(request.RequestUri!.Host);
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(corpo, Encoding.UTF8, "application/json") });
        }
    }

    private static MercadoFinanceiroService Criar(Falso falso, params (string, string)[] config) => new(
        new HttpClient(falso),
        new ConfigurationBuilder().AddInMemoryCollection(config.ToDictionary(c => c.Item1, c => (string?)c.Item2).Append(new("AlphaVantage:ApiKey", ""))).Build(),
        new MemoryCache(new MemoryCacheOptions()));

    private const string Brapi = """{"results":[{"symbol":"PETR4","longName":"Petrobras","regularMarketPrice":40.8,"historicalDataPrice":[{"date":1766372400,"open":40,"high":41,"low":39,"close":40.5,"volume":10}]}]}""";

    [Fact]
    public async Task Consulta_RegistraAFonteUsada_E_DizQuandoVemDoCache()
    {
        var falso = new Falso(_ => (HttpStatusCode.OK, Brapi));
        var servico = Criar(falso);

        var primeira = await servico.ConsultarAtivoDetalhadoAsync("PETR4");
        var segunda = await servico.ConsultarAtivoDetalhadoAsync("PETR4");

        var etapa = Assert.Single(primeira.Rastro);
        Assert.Equal(("brapi", "ok"), (etapa.Fonte, etapa.Resultado));
        Assert.False(primeira.DoCache);
        Assert.True(segunda.DoCache);
        Assert.Equal(1, falso.Chamadas);
    }

    [Fact]
    public async Task Consulta_RegistraAFonteQueFalhou_AntesDaReserva()
    {
        var falso = new Falso(host => host.Contains("coingecko")
            ? (HttpStatusCode.InternalServerError, "{}")
            : (HttpStatusCode.OK, """{"symbol":"BTC/USD","name":"Bitcoin","values":[{"datetime":"2026-12-22","open":"1","high":"2","low":"1","close":"2"},{"datetime":"2026-12-21","open":"1","high":"1","low":"1","close":"1"}],"close":"2","previous_close":"1"}"""));
        var servico = Criar(falso, ("TwelveData:ApiKey", "chave-de-teste"));

        var resposta = await servico.ConsultarAtivoDetalhadoAsync("BTC");

        Assert.Equal(new[] { ("CoinGecko", "falhou"), ("Twelve Data", "ok") }, resposta.Rastro.Select(e => (e.Fonte, e.Resultado)));
        Assert.DoesNotContain("chave-de-teste", System.Text.Json.JsonSerializer.Serialize(resposta));
    }
}

public class CorsTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Theory]
    [InlineData("https://vinicius-calegari.github.io", true)]
    [InlineData("https://exemplo.invalid", false)]
    public async Task SoOSitePublicadoPodeLerAApi(string origem, bool permitido)
    {
        var pedido = new HttpRequestMessage(HttpMethod.Get, "/api/ativos/sugestoes");
        pedido.Headers.Add("Origin", origem);

        var resposta = await factory.CreateClient().SendAsync(pedido);

        Assert.Equal(permitido, resposta.Headers.Contains("Access-Control-Allow-Origin"));
    }
}
