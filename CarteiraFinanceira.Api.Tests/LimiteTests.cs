using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using System.Net;
using Xunit;

namespace CarteiraFinanceira.Api.Tests;

public class LimiteTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private static async Task<HttpStatusCode> Pedir(HttpClient cliente, string visitante)
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Get, "/api/inicio/status");
        pedido.Headers.Add("CF-Connecting-IP", visitante);
        using var resposta = await cliente.SendAsync(pedido);
        return resposta.StatusCode;
    }

    [Theory]
    [InlineData("CF-Connecting-IP", HttpStatusCode.OK)] // behind the proxy: each visitor has a limit
    [InlineData("", HttpStatusCode.TooManyRequests)]    // not configured: a forged header changes nothing
    public async Task LimiteEhPorVisitante_SoQuandoOProxyInformaOIp(string cabecalho, HttpStatusCode outroVisitante)
    {
        using var app = factory.WithWebHostBuilder(b => b.UseSetting("LimiteDeConsultas:CabecalhoIpCliente", cabecalho));
        var cliente = app.CreateClient();

        for (var i = 0; i < 60; i++)
            Assert.Equal(HttpStatusCode.OK, await Pedir(cliente, "203.0.113.1"));

        Assert.Equal(HttpStatusCode.TooManyRequests, await Pedir(cliente, "203.0.113.1"));
        Assert.Equal(outroVisitante, await Pedir(cliente, "203.0.113.2"));
    }
}
