using CarteiraFinanceira.Api.Services;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using System.Net;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddMemoryCache();
builder.Services.AddHealthChecks();
builder.Services.AddProblemDetails();
// The same front is also published on GitHub Pages, which opens instantly while this free server wakes up.
var origens = builder.Configuration.GetSection("Cors:Origens").Get<string[]>() ?? ["https://vinicius-calegari.github.io"];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.WithOrigins(origens).WithMethods("GET")));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    // Behind a proxy every request arrives from the proxy's own address, so all visitors would share one limit.
    // Set this only where the proxy overwrites the header (Render: see Dockerfile.render), or anyone could forge it.
    var cabecalhoIp = builder.Configuration["LimiteDeConsultas:CabecalhoIpCliente"];
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: Visitante(context, cabecalhoIp),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 60,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});

builder.Services.AddHttpClient<IConsultaAtivoService, MercadoFinanceiroService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
    // CoinGecko refuses requests without a User-Agent (HTTP 403).
    client.DefaultRequestHeaders.UserAgent.ParseAdd("CapitalSync/1.0");
});

builder.Services.AddHttpClient<BuscaAtivosService>(client =>
{
    // Suggestions must feel instant: give up quickly and fall back to the fixed list.
    client.Timeout = TimeSpan.FromSeconds(4);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("CapitalSync/1.0");
});

var app = builder.Build();

app.UseExceptionHandler(exceptionHandlerApp =>
{
    exceptionHandlerApp.Run(async context =>
    {
        var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
        var problem = new ProblemDetails
        {
            Status = StatusCodes.Status500InternalServerError,
            Title = "Erro interno ao processar a requisição",
            Detail = app.Environment.IsDevelopment() ? exception?.Message : null
        };
        context.Response.StatusCode = problem.Status.Value;
        await context.Response.WriteAsJsonAsync(problem);
    });
});

app.UseHttpsRedirection();
// Before the rate limiter, so a refused request still tells the browser why.
app.UseCors();
app.UseRateLimiter();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthorization();

app.MapHealthChecks("/health").DisableRateLimiting();
app.MapControllers();
app.MapFallbackToFile("index.html").DisableRateLimiting();

app.Run();

static string Visitante(HttpContext context, string? cabecalho) =>
    !string.IsNullOrEmpty(cabecalho) && IPAddress.TryParse(context.Request.Headers[cabecalho].ToString(), out var ip)
        ? ip.ToString()
        : context.Connection.RemoteIpAddress?.ToString() ?? "unknown";

public partial class Program { }
