using CarteiraFinanceira.Api.Services;
using Xunit;

namespace CarteiraFinanceira.Api.Tests;

public class ProvedorIndisponivelTests
{
    [Theory]
    [InlineData("We have detected your API key as demo and our standard API rate limit is 25 requests per day.")]
    [InlineData("Thank you for using Alpha Vantage! Please consider spreading out your free API requests more sparingly (1 request per second).")]
    public void LimiteDiario_ViraMensagemDeLimite(string texto)
    {
        var erro = ProvedorIndisponivelException.DeAlphaVantage(texto);
        Assert.NotNull(erro);
        Assert.Contains("limite diário", erro!.Message);
    }

    [Fact]
    public void ChaveInvalida_ViraMensagemDeConfiguracao()
    {
        var erro = ProvedorIndisponivelException.DeAlphaVantage("the parameter apikey is invalid or missing.");
        Assert.NotNull(erro);
        Assert.Contains("chave", erro!.Message);
    }

    [Fact]
    public void ChaveDeDemonstracao_ViraMensagemDeConfiguracao()
    {
        var erro = ProvedorIndisponivelException.DeAlphaVantage(
            "The **demo** API key is for demo purposes only. Please claim your free API key at (https://www.alphavantage.co/support/#api-key) to explore our full API offerings.");
        Assert.NotNull(erro);
        Assert.Contains("chave", erro!.Message);
    }

    [Fact]
    public void OutroErro_NaoEhRecusaDoProvedor()
    {
        Assert.Null(ProvedorIndisponivelException.DeAlphaVantage("Invalid API call. Please retry or visit the documentation."));
    }
}
