using CarteiraFinanceira.Api.Services;
using Microsoft.AspNetCore.Mvc.Testing;
using System.Net;
using Xunit;

namespace CarteiraFinanceira.Api.Tests;

public class BuscaAtivosTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public void Catalogo_EncontraPeloCodigo()
    {
        var r = BuscaAtivosService.BuscarNoCatalogo("BT");
        Assert.Equal("BTC", r[0].Codigo);
    }

    [Fact]
    public void Catalogo_EncontraPeloNome_SemDiferenciarMaiusculas()
    {
        var r = BuscaAtivosService.BuscarNoCatalogo("google");
        Assert.Contains(r, s => s.Codigo == "GOOGL");
    }

    [Fact]
    public void Catalogo_CodigoExatoVemPrimeiro()
    {
        var r = BuscaAtivosService.BuscarNoCatalogo("v");
        Assert.Equal("V", r[0].Codigo);
    }

    [Fact]
    public void Catalogo_CodigoMaisCurtoVemAntes()
    {
        // "BT" matches only BTC in the list; "A" matches AAPL, AMZN, AMD, ADA, AVAX by prefix.
        var r = BuscaAtivosService.BuscarNoCatalogo("A");
        Assert.Equal(3, r[0].Codigo.Length);
    }

    [Fact]
    public async Task Buscar_SemTermo_RetornaBadRequest()
    {
        var response = await factory.CreateClient().GetAsync("/api/ativos/buscar?termo=%20");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
