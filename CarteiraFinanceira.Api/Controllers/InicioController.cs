using Microsoft.AspNetCore.Mvc;

namespace CarteiraFinanceira.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class InicioController : ControllerBase
{
    [HttpGet("status")]
    public IActionResult Status()
    {
        return Ok(new
        {
            projeto = "CapitalSync",
            descricao = "Aplicacao full stack em C# com painel web, consultas multiplas e historico de precos.",
            provedor = "brapi, Twelve Data, CoinGecko e Alpha Vantage",
            stack = new[]
            {
                "ASP.NET Core Web API",
                "React, TypeScript, Three.js e GSAP",
                "HttpClient",
                "System.Text.Json"
            }
        });
    }
}
