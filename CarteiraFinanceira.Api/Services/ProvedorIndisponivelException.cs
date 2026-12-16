namespace CarteiraFinanceira.Api.Services;

/// <summary>
/// The market data provider refused the request for a reason that is not
/// "symbol not found": daily limit reached, missing or invalid API key, or a
/// premium-only endpoint. Kept apart so the user sees the real cause.
/// </summary>
public sealed class ProvedorIndisponivelException(string mensagem, string? detalhe = null)
    : InvalidOperationException(mensagem)
{
    public string? Detalhe { get; } = detalhe;

    private static readonly string[] SinaisDeLimite =
        ["rate limit", "requests per day", "call frequency", "premium", "spreading out", "thank you for using"];

    // Alpha Vantage: "the parameter apikey is invalid or missing" and, for the demo key,
    // "Please claim your free API key". ("Invalid API call" means a bad symbol.)
    private static readonly string[] SinaisDeChave = ["apikey", "claim your free api key"];

    /// <summary>Returns a provider error for Alpha Vantage's text, or null when it is something else.</summary>
    public static ProvedorIndisponivelException? DeAlphaVantage(string mensagemOriginal)
    {
        var texto = mensagemOriginal.ToLowerInvariant();
        if (SinaisDeLimite.Any(texto.Contains))
            return new ProvedorIndisponivelException(
                "O limite diário de consultas da Alpha Vantage foi atingido. Ações internacionais e criptomoedas voltam a funcionar amanhã; ações da B3 continuam disponíveis.",
                mensagemOriginal);
        if (SinaisDeChave.Any(texto.Contains))
            return new ProvedorIndisponivelException(
                "A chave da Alpha Vantage não está configurada ou é inválida. Ações internacionais e criptomoedas ficam indisponíveis até isso ser corrigido.",
                mensagemOriginal);
        return null;
    }
}
