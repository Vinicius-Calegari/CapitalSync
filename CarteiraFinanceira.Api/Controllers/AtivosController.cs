using CarteiraFinanceira.Api.Models;
using CarteiraFinanceira.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace CarteiraFinanceira.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AtivosController(IConsultaAtivoService consultaAtivoService) : ControllerBase
{
    private readonly IConsultaAtivoService _consultaAtivoService = consultaAtivoService;

    [HttpGet("consultar")]
    [ProducesResponseType(typeof(ConsultaAtivoDetalhadaResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status502BadGateway)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> Consultar([FromQuery] string ativo, [FromQuery] int periodo = 30)
    {
        if (string.IsNullOrWhiteSpace(ativo))
        {
            return BadRequest(new ApiErrorResponse
            {
                Mensagem = "Informe o c\u00f3digo do ativo para consulta."
            });
        }

        try
        {
            var result = await _consultaAtivoService.ConsultarAtivoDetalhadoAsync(ativo, periodo);
            return Ok(result);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new ApiErrorResponse { Mensagem = ex.Message });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new ApiErrorResponse { Mensagem = ex.Message });
        }
        catch (ProvedorIndisponivelException ex)
        {
            // The provider's own text can contain the API key: never send it to the browser.
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ApiErrorResponse
            {
                Mensagem = ex.Message
            });
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new ApiErrorResponse
            {
                Mensagem = "N\u00e3o foi poss\u00edvel obter dados da API externa."
            });
        }
        catch (Exception)
        {
            return BadRequest(new ApiErrorResponse
            {
                Mensagem = "N\u00e3o foi poss\u00edvel concluir a consulta."
            });
        }
    }

    [HttpGet("multiplas")]
    [ProducesResponseType(typeof(ConsultaLoteResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ConsultarMultiplas([FromQuery] string ativos)
    {
        if (string.IsNullOrWhiteSpace(ativos))
        {
            return BadRequest(new ApiErrorResponse
            {
                Mensagem = "Informe um ou mais ativos separados por v\u00edrgula."
            });
        }

        try
        {
            var assetList = ativos
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

            var result = await _consultaAtivoService.ConsultarMultiplosAtivosAsync(assetList);
            return Ok(result);
        }
        catch (Exception)
        {
            return BadRequest(new ApiErrorResponse
            {
                Mensagem = "N\u00e3o foi poss\u00edvel concluir a consulta em lote."
            });
        }
    }

    /// <summary>Suggestions while the user types: ticker or company name.</summary>
    [HttpGet("buscar")]
    [ProducesResponseType(typeof(IReadOnlyList<SugestaoAtivoResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Buscar([FromQuery] string? termo, [FromServices] BuscaAtivosService busca, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(termo) || termo.Trim().Length > 40)
            return BadRequest(new ApiErrorResponse { Mensagem = "Digite de 1 a 40 caracteres para buscar." });
        return Ok(await busca.BuscarAsync(termo, ct));
    }

    [HttpGet("sugestoes")]
    [ProducesResponseType(typeof(IReadOnlyList<SugestaoAtivoResponse>), StatusCodes.Status200OK)]
    public IActionResult Sugestoes()
    {
        return Ok(_consultaAtivoService.ObterSugestoesPadrao());
    }
}
