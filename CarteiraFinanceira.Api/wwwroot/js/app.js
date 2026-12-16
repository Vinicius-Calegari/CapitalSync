const state = {
    periodo: 30,
    ativoAtual: null,
    historicoAtual: [],
    watchlist: [],
    errosLote: [],
    sugestoes: [],
    hoverIndex: null
};

const storageKeys = {
    watchlist: "carteira-financeira-watchlist",
    periodo: "carteira-financeira-periodo",
    ultimo: "capitalsync-ultimo-ativo",
    tema: "capitalsync-tema"
};

// The first asset shown: a B3 stock, served by brapi without an API key.
const ATIVO_INICIAL = "PETR4";

const fallbackSuggestions = [
    { codigo: "PETR4", nome: "Petrobras", categoria: "Bolsa brasileira" },
    { codigo: "VALE3", nome: "Vale", categoria: "Bolsa brasileira" },
    { codigo: "AAPL", nome: "Apple", categoria: "Ações internacionais" },
    { codigo: "MSFT", nome: "Microsoft", categoria: "Tecnologia" },
    { codigo: "BTC", nome: "Bitcoin", categoria: "Criptomoedas" },
    { codigo: "ETH", nome: "Ethereum", categoria: "Criptomoedas" }
];

const CHART = { width: 860, height: 340, top: 16, bottom: 16 };

const $ = (id) => document.getElementById(id);
const refs = {
    form: $("search-form"),
    input: $("asset-input"),
    button: $("search-button"),
    quickChips: $("quick-chips"),
    loadingState: $("loading-state"),
    loadingText: $("loading-text"),
    errorState: $("error-state"),
    watchlist: $("watchlist"),
    batchErrors: $("batch-errors"),
    periodSwitch: $("period-switch"),
    chart: $("price-chart"),
    chartSurface: $("chart-surface"),
    tooltip: $("chart-tooltip"),
    tooltipDate: $("tooltip-date"),
    tooltipPrice: $("tooltip-price"),
    sourceProvider: $("source-provider"),
    assetName: $("asset-name"),
    assetCode: $("asset-code"),
    assetType: $("asset-type"),
    assetMarket: $("asset-market"),
    assetPrice: $("asset-price"),
    assetVariation: $("asset-variation"),
    assetUpdated: $("asset-updated"),
    assetOpen: $("asset-open"),
    assetHigh: $("asset-high"),
    assetLow: $("asset-low"),
    assetPreviousClose: $("asset-previous-close"),
    assetVolume: $("asset-volume"),
    assetStatus: $("asset-status"),
    assetSource: $("asset-source"),
    chartMax: $("chart-max"),
    chartMin: $("chart-min"),
    chartPeriodVariation: $("chart-period-variation"),
    chartStartDate: $("chart-start-date"),
    chartMidDate: $("chart-mid-date"),
    chartEndDate: $("chart-end-date"),
    themeToggle: $("theme-toggle"),
    suggestions: $("suggestions")
};

const dot = document.createElement("span");
dot.className = "chart-dot hidden";
refs.chartSurface.appendChild(dot);

document.addEventListener("DOMContentLoaded", async () => {
    drawGuilloche();
    hydrateState();
    bindEvents();
    renderQuickChips(state.sugestoes);
    renderWatchlist();
    updatePeriodButtons();
    updateThemeLabel();
    renderChart();

    void loadApiStatus();
    void loadSuggestions();
    await loadAssetDetail(readStorage(storageKeys.ultimo) || ATIVO_INICIAL);
});

function bindEvents() {
    refs.form.addEventListener("submit", handleSearchSubmit);
    refs.quickChips.addEventListener("click", handleSymbolClick);
    refs.watchlist.addEventListener("click", handleSymbolClick);
    refs.periodSwitch.addEventListener("click", handlePeriodClick);
    refs.themeToggle.addEventListener("click", toggleTheme);
    document.querySelector("[data-fill]")?.addEventListener("click", (event) => {
        refs.input.value = event.currentTarget.dataset.fill;
        refs.form.requestSubmit();
    });

    refs.input.addEventListener("input", handleSuggestInput);
    refs.input.addEventListener("keydown", handleSuggestKey);
    refs.input.addEventListener("blur", () => setTimeout(closeSuggestions, 120));
    refs.input.addEventListener("focus", () => { if (refs.input.value.trim()) handleSuggestInput(); });
    refs.suggestions.addEventListener("mousedown", (event) => event.preventDefault());
    refs.suggestions.addEventListener("click", (event) => {
        const option = event.target.closest("[data-index]");
        if (option) chooseSuggestion(Number(option.dataset.index));
    });

    refs.chart.addEventListener("pointermove", handleChartPointer);
    refs.chart.addEventListener("pointerdown", handleChartPointer);
    refs.chart.addEventListener("pointerleave", () => setHover(null));
    refs.chart.addEventListener("blur", () => setHover(null));
    refs.chart.addEventListener("keydown", handleChartKey);
}

/* ---------- suggestions while typing ---------- */
const suggest = { items: [], active: -1, timer: 0, seq: 0, cache: new Map() };

// With "PETR4, VA" the suggestions are for the last code being typed.
function currentTerm() {
    const parts = refs.input.value.split(",");
    return parts[parts.length - 1].trim();
}

function handleSuggestInput() {
    clearTimeout(suggest.timer);
    const term = currentTerm();
    if (!term) {
        closeSuggestions();
        return;
    }
    suggest.timer = setTimeout(() => void fetchSuggestions(term), 180);
}

async function fetchSuggestions(term) {
    const key = term.toUpperCase();
    const seq = ++suggest.seq;
    let items = suggest.cache.get(key);
    if (!items) {
        try {
            items = await fetchJson(`/api/ativos/buscar?termo=${encodeURIComponent(term)}`);
            suggest.cache.set(key, items);
        } catch {
            items = [];
        }
    }
    // Ignore answers that arrive after the user kept typing.
    if (seq !== suggest.seq || currentTerm().toUpperCase() !== key) return;
    renderSuggestions(Array.isArray(items) ? items : [], term);
}

function renderSuggestions(items, term) {
    suggest.items = items;
    suggest.active = items.length ? 0 : -1;

    if (items.length === 0) {
        refs.suggestions.innerHTML = `<li class="suggest__empty" role="option" aria-disabled="true">Nenhum ativo encontrado para “${escapeHtml(term)}”. Você ainda pode buscar pelo código exato.</li>`;
    } else {
        refs.suggestions.innerHTML = items
            .map((item, index) => {
                const quote = item.preco != null
                    ? `<span class="suggest__quote">${escapeHtml(formatCurrency(item.preco, item.moeda || "BRL"))}${item.variacao != null ? `<small class="${getVariationClass(item.variacao)}-text">${escapeHtml(formatPercent(item.variacao))}</small>` : ""}</span>`
                    : "";
                return `
                <li id="sugestao-${index}" role="option" data-index="${index}" aria-selected="${index === 0}">
                    <span class="suggest__code">${highlight(item.codigo, term)}</span>
                    <span class="suggest__name">${highlight(item.nome, term)}</span>
                    <span class="suggest__cat">${escapeHtml(item.categoria)}</span>
                    ${quote}
                </li>`;
            })
            .join("");
    }

    refs.suggestions.classList.remove("hidden");
    refs.input.setAttribute("aria-expanded", "true");
    updateActiveSuggestion();
}

// Marks the typed part inside the code or name; everything else is escaped.
function highlight(text, term) {
    const raw = String(text ?? "");
    // Folds accents one character at a time, so positions match the original text.
    const fold = (value) => [...value].map((ch) => ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().charAt(0) || ch).join("");
    const at = fold(raw).indexOf(fold(term));
    if (!term || at < 0) return escapeHtml(raw);
    return `${escapeHtml(raw.slice(0, at))}<mark>${escapeHtml(raw.slice(at, at + term.length))}</mark>${escapeHtml(raw.slice(at + term.length))}`;
}

function updateActiveSuggestion() {
    refs.suggestions.querySelectorAll("[data-index]").forEach((li) => {
        const on = Number(li.dataset.index) === suggest.active;
        li.setAttribute("aria-selected", String(on));
        if (on) li.scrollIntoView({ block: "nearest" });
    });
    if (suggest.active >= 0) refs.input.setAttribute("aria-activedescendant", `sugestao-${suggest.active}`);
    else refs.input.removeAttribute("aria-activedescendant");
}

function handleSuggestKey(event) {
    const open = !refs.suggestions.classList.contains("hidden");
    if (event.key === "Escape") {
        if (open) {
            event.preventDefault();
            closeSuggestions();
        }
        return;
    }
    if (!open || suggest.items.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        suggest.active = (suggest.active + step + suggest.items.length) % suggest.items.length;
        updateActiveSuggestion();
    } else if (event.key === "Enter" && suggest.active >= 0) {
        event.preventDefault();
        chooseSuggestion(suggest.active);
    }
}

function chooseSuggestion(index) {
    const item = suggest.items[index];
    if (!item) return;
    const parts = refs.input.value.split(",").map((part) => part.trim()).filter(Boolean);
    closeSuggestions();
    if (parts.length > 1) {
        // Building a list: complete the last code and let the user keep typing.
        parts[parts.length - 1] = item.codigo;
        refs.input.value = `${parts.join(", ")}, `;
        refs.input.focus();
        return;
    }
    refs.input.value = item.codigo;
    void loadAssetDetail(item.codigo);
}

function closeSuggestions() {
    clearTimeout(suggest.timer);
    suggest.seq++;
    suggest.items = [];
    suggest.active = -1;
    refs.suggestions.classList.add("hidden");
    refs.suggestions.innerHTML = "";
    refs.input.setAttribute("aria-expanded", "false");
    refs.input.removeAttribute("aria-activedescendant");
}

/* ---------- theme ---------- */
function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    writeStorage(storageKeys.tema, next);
    updateThemeLabel();
}

function updateThemeLabel() {
    const dark = document.documentElement.dataset.theme === "dark";
    refs.themeToggle.setAttribute("aria-label", dark ? "Usar tema claro" : "Usar tema escuro");
    document.querySelector('meta[name="theme-color"]').content = dark ? "#0e1a16" : "#f4f6f2";
}

/* A rosette like the security background of a banknote: rotated ellipses
   with hairline strokes. Drawn once, behind the price. */
function drawGuilloche() {
    const group = $("guilloche");
    const parts = [];
    for (let i = 0; i < 36; i++) {
        const angle = (i * 180) / 36;
        parts.push(`<ellipse rx="92" ry="34" transform="rotate(${angle})" />`);
        parts.push(`<ellipse rx="58" ry="20" transform="rotate(${angle + 2.5})" />`);
    }
    group.innerHTML = parts.join("");
}

/* ---------- events ---------- */
async function handleSearchSubmit(event) {
    event.preventDefault();
    closeSuggestions();
    const symbols = parseSymbols(refs.input.value);

    if (symbols.length === 0) {
        showError("Digite o código de um ativo, como PETR4, AAPL ou BTC.");
        return;
    }

    state.errosLote = [];
    renderBatchErrors();

    if (symbols.length === 1) {
        await loadAssetDetail(symbols[0]);
        return;
    }

    await loadMultipleAssets(symbols);
}

async function handleSymbolClick(event) {
    const target = event.target.closest("[data-symbol]");
    if (!target) return;
    refs.input.value = target.dataset.symbol;
    await loadAssetDetail(target.dataset.symbol);
}

async function handlePeriodClick(event) {
    const target = event.target.closest("[data-period]");
    if (!target) return;

    const nextPeriod = Number.parseInt(target.dataset.period, 10);
    if (!Number.isFinite(nextPeriod) || nextPeriod === state.periodo) return;

    const previous = state.periodo;
    state.periodo = nextPeriod;
    updatePeriodButtons();

    if (state.ativoAtual?.codigo) {
        const ok = await loadAssetDetail(state.ativoAtual.codigo);
        if (!ok) {
            // Keep the buttons in step with the chart that is still on screen.
            state.periodo = previous;
            updatePeriodButtons();
            return;
        }
    }
    persistState();
}

/* ---------- data ---------- */
async function loadApiStatus() {
    try {
        const data = await fetchJson("/api/inicio/status");
        if (data?.provedor) refs.sourceProvider.textContent = data.provedor.replace(" + ", " e ");
    } catch {
        /* the footer keeps its default text */
    }
}

async function loadSuggestions() {
    try {
        const data = await fetchJson("/api/ativos/sugestoes");
        state.sugestoes = Array.isArray(data) && data.length > 0 ? data : fallbackSuggestions;
    } catch {
        state.sugestoes = fallbackSuggestions;
    }
    renderQuickChips(state.sugestoes);
}

async function loadMultipleAssets(symbols) {
    clearError();
    setLoading(true, `Consultando ${symbols.length} ativos…`);

    try {
        const data = await fetchJson(`/api/ativos/multiplas?ativos=${encodeURIComponent(symbols.join(","))}`);
        state.errosLote = Array.isArray(data.erros) ? data.erros : [];

        if (Array.isArray(data.ativos) && data.ativos.length > 0) {
            state.watchlist = mergeWatchlist(state.watchlist, data.ativos);
            persistState();
            renderWatchlist();
            renderBatchErrors();
            await loadAssetDetail(data.ativos[0].codigo);
            return;
        }

        renderBatchErrors();
        showError(state.errosLote[0]?.mensagem ?? "Nenhum dos ativos foi encontrado.");
    } catch (error) {
        showError(error.message);
    } finally {
        setLoading(false);
    }
}

async function loadAssetDetail(symbol) {
    const cleanSymbol = sanitizeSymbol(symbol);
    if (!cleanSymbol) {
        showError("Digite o código de um ativo, como PETR4, AAPL ou BTC.");
        return false;
    }

    clearError();
    setLoading(true, `Carregando ${cleanSymbol}…`);

    try {
        const data = await fetchJson(`/api/ativos/consultar?ativo=${encodeURIComponent(cleanSymbol)}&periodo=${state.periodo}`);

        state.ativoAtual = data.ativo;
        state.historicoAtual = Array.isArray(data.historico) ? data.historico : [];
        state.watchlist = upsertWatchlist(state.watchlist, data.ativo);
        state.hoverIndex = null;

        persistState();
        writeStorage(storageKeys.ultimo, data.ativo.codigo);
        refs.input.value = "";

        renderDashboard();
        return true;
    } catch (error) {
        showError(error.message);
        if (!state.ativoAtual) renderUnavailable(cleanSymbol);
        return false;
    } finally {
        setLoading(false);
    }
}

/* ---------- render ---------- */
function renderDashboard() {
    renderAssetCard();
    renderWatchlist();
    renderBatchErrors();
    renderQuickChips(state.sugestoes);
    renderChart();
}

function renderUnavailable(symbol) {
    refs.assetCode.textContent = symbol;
    refs.assetName.textContent = "Cotação indisponível";
    refs.assetType.textContent = "Escolha outro ativo nos atalhos acima.";
}

function renderAssetCard() {
    const asset = state.ativoAtual;
    if (!asset) return;

    refs.assetName.textContent = asset.nomeAtivo;
    refs.assetCode.textContent = asset.codigo;
    refs.assetMarket.textContent = asset.mercado || "";
    refs.assetType.textContent = describeType(asset.tipoAtivo, asset.moeda);
    refs.assetPrice.textContent = formatCurrency(asset.precoAtual, asset.moeda);
    refs.assetVariation.textContent = formatVariation(asset.variacaoPercentual, asset.variacaoAbsoluta, asset.moeda);
    refs.assetVariation.className = `change ${getVariationClass(asset.variacaoPercentual)}`;
    refs.assetUpdated.textContent = asset.ultimaAtualizacaoUtc ? `Atualizado em ${formatDateTime(asset.ultimaAtualizacaoUtc)}` : "";
    refs.assetOpen.textContent = formatCurrency(asset.abertura, asset.moeda);
    refs.assetHigh.textContent = formatCurrency(asset.maximaDia, asset.moeda);
    refs.assetLow.textContent = formatCurrency(asset.minimaDia, asset.moeda);
    refs.assetPreviousClose.textContent = formatCurrency(asset.fechamentoAnterior, asset.moeda);
    refs.assetVolume.textContent = asset.volume ? formatCompactNumber(asset.volume) : "—";
    refs.assetSource.textContent = asset.origemConsulta || "—";
    refs.assetStatus.textContent = "";

    document.title = `${asset.codigo} ${formatCurrency(asset.precoAtual, asset.moeda)} · CapitalSync`;
}

function describeType(tipo, moeda) {
    const nomes = { Acao: "Ação", Criptomoeda: "Criptomoeda" };
    const base = nomes[tipo] || tipo || "";
    return moeda ? `${base}, cotada em ${moeda}` : base;
}

function chartPoints() {
    const points = state.historicoAtual;
    const prices = points.map((point) => Number(point.fechamento));
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    const plotHeight = CHART.height - CHART.top - CHART.bottom;
    return points.map((point, index) => ({
        x: (CHART.width / Math.max(points.length - 1, 1)) * index,
        y: CHART.top + plotHeight - ((Number(point.fechamento) - min) / range) * plotHeight,
        value: Number(point.fechamento),
        date: point.data
    }));
}

function renderChart() {
    const points = state.historicoAtual;
    const asset = state.ativoAtual;
    setHover(null);

    if (!asset || points.length === 0) {
        refs.chart.innerHTML = `<text class="chart-empty" x="${CHART.width / 2}" y="${CHART.height / 2}" text-anchor="middle">${asset ? "Sem histórico para este período." : ""}</text>`;
        for (const key of ["chartMax", "chartMin", "chartPeriodVariation"]) refs[key].textContent = "—";
        for (const key of ["chartStartDate", "chartMidDate", "chartEndDate"]) refs[key].textContent = "";
        return;
    }

    const coords = chartPoints();
    const prices = coords.map((point) => point.value);
    const first = prices[0];
    const last = prices[prices.length - 1];
    const change = first !== 0 ? ((last - first) / first) * 100 : 0;
    const trend = getVariationClass(change);

    refs.chartMax.textContent = formatCurrency(Math.max(...prices), asset.moeda);
    refs.chartMin.textContent = formatCurrency(Math.min(...prices), asset.moeda);
    refs.chartPeriodVariation.textContent = formatPercent(change);
    refs.chartPeriodVariation.className = trend === "positive" ? "positive-text" : trend === "negative" ? "negative-text" : "";

    refs.chartStartDate.textContent = formatShortDate(points[0].data);
    refs.chartMidDate.textContent = formatShortDate(points[Math.floor(points.length / 2)].data);
    refs.chartEndDate.textContent = formatShortDate(points[points.length - 1].data);

    const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
    const area = `${line} L${CHART.width} ${CHART.height} L0 ${CHART.height} Z`;
    const grid = [0.25, 0.5, 0.75]
        .map((f) => `<line class="chart-grid" x1="0" x2="${CHART.width}" y1="${(CHART.height * f).toFixed(1)}" y2="${(CHART.height * f).toFixed(1)}" />`)
        .join("");
    const lineClass = trend === "positive" ? "is-up" : trend === "negative" ? "is-down" : "";

    refs.chart.innerHTML = `${grid}
        <path class="chart-area ${lineClass}" d="${area}" />
        <path class="chart-line ${lineClass}" d="${line}" />
        <line id="chart-cross" class="chart-cross hidden" x1="0" x2="0" y1="0" y2="${CHART.height}" />`;
    refs.chart.setAttribute(
        "aria-label",
        `Gráfico de ${asset.codigo} em ${state.periodo} dias: de ${formatCurrency(first, asset.moeda)} a ${formatCurrency(last, asset.moeda)}, ${formatPercent(change)}. Use as setas para percorrer os dias.`
    );
    dot.style.borderColor = trend === "positive" ? "var(--up)" : trend === "negative" ? "var(--down)" : "var(--accent)";
}

function handleChartPointer(event) {
    if (state.historicoAtual.length === 0) return;
    const box = refs.chart.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(ratio * (state.historicoAtual.length - 1)));
}

function handleChartKey(event) {
    const total = state.historicoAtual.length;
    if (total === 0) return;
    const current = state.hoverIndex ?? total - 1;
    const moves = { ArrowLeft: -1, ArrowRight: 1, Home: -total, End: total };
    if (!(event.key in moves)) return;
    event.preventDefault();
    setHover(Math.min(total - 1, Math.max(0, current + moves[event.key])));
}

function setHover(index) {
    state.hoverIndex = index;
    const cross = document.getElementById("chart-cross");
    if (index === null || !state.ativoAtual) {
        refs.tooltip.classList.add("hidden");
        dot.classList.add("hidden");
        cross?.classList.add("hidden");
        return;
    }

    const point = chartPoints()[index];
    const xPct = (point.x / CHART.width) * 100;
    const yPct = (point.y / CHART.height) * 100;

    cross?.setAttribute("x1", point.x);
    cross?.setAttribute("x2", point.x);
    cross?.classList.remove("hidden");

    dot.style.left = `${xPct}%`;
    dot.style.top = `${yPct}%`;
    dot.classList.remove("hidden");

    refs.tooltipDate.textContent = formatLongDate(point.date);
    refs.tooltipPrice.textContent = formatCurrency(point.value, state.ativoAtual.moeda);
    refs.tooltip.style.left = `${Math.min(88, Math.max(12, xPct))}%`;
    refs.tooltip.style.top = yPct > 40 ? "4px" : "auto";
    refs.tooltip.style.bottom = yPct > 40 ? "auto" : "4px";
    refs.tooltip.classList.remove("hidden");
}

function renderQuickChips(suggestions) {
    const entries = suggestions.length > 0 ? suggestions : fallbackSuggestions;
    const current = state.ativoAtual?.codigo;
    refs.quickChips.innerHTML = entries
        .map((item) => `
            <button type="button" class="chip ${item.codigo === current ? "is-active" : ""}" data-symbol="${escapeHtml(item.codigo)}">
                ${escapeHtml(item.codigo)} <span>${escapeHtml(item.nome)}</span>
            </button>`)
        .join("");
}

function renderWatchlist() {
    if (state.watchlist.length === 0) {
        refs.watchlist.innerHTML = '<p class="empty">Os ativos que você consultar aparecem aqui.</p>';
        return;
    }

    refs.watchlist.innerHTML = state.watchlist
        .map((item) => {
            const isActive = item.codigo === state.ativoAtual?.codigo;
            return `
                <button type="button" class="watch-item ${isActive ? "is-active" : ""}" data-symbol="${escapeHtml(item.codigo)}" ${isActive ? 'aria-current="true"' : ""}>
                    <strong>${escapeHtml(item.codigo)}</strong>
                    <span class="watch-item__price">${escapeHtml(formatCurrency(item.precoAtual, item.moeda))}</span>
                    <span class="watch-item__name">${escapeHtml(item.nomeAtivo)}</span>
                    <span class="change ${getVariationClass(item.variacaoPercentual)}">${escapeHtml(formatPercent(item.variacaoPercentual))}</span>
                </button>`;
        })
        .join("");
}

function renderBatchErrors() {
    refs.batchErrors.innerHTML = state.errosLote
        .map((item) => `<div class="batch-error"><strong>${escapeHtml(item.codigo)}</strong>: ${escapeHtml(item.mensagem)}</div>`)
        .join("");
}

function setLoading(isLoading, message = "Carregando…") {
    refs.loadingText.textContent = message;
    refs.loadingState.classList.toggle("hidden", !isLoading);
    refs.button.disabled = isLoading;
}

function showError(message) {
    refs.errorState.textContent = message;
    refs.errorState.classList.remove("hidden");
}

function clearError() {
    refs.errorState.textContent = "";
    refs.errorState.classList.add("hidden");
}

function updatePeriodButtons() {
    refs.periodSwitch.querySelectorAll("[data-period]").forEach((button) => {
        const active = Number.parseInt(button.dataset.period, 10) === state.periodo;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
    });
}

/* ---------- state ---------- */
function hydrateState() {
    const savedWatchlist = safeJsonParse(readStorage(storageKeys.watchlist));
    const savedPeriod = Number.parseInt(readStorage(storageKeys.periodo) ?? "30", 10);

    state.watchlist = Array.isArray(savedWatchlist) ? savedWatchlist.filter((item) => item && item.codigo).slice(0, 8) : [];
    state.periodo = [7, 30, 90, 180].includes(savedPeriod) ? savedPeriod : 30;
    state.sugestoes = fallbackSuggestions;
}

function persistState() {
    writeStorage(storageKeys.watchlist, JSON.stringify(state.watchlist.slice(0, 8)));
    writeStorage(storageKeys.periodo, String(state.periodo));
}

function readStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* private mode: nothing is remembered between visits */
    }
}

function upsertWatchlist(current, nextAsset) {
    const filtered = current.filter((item) => item.codigo !== nextAsset.codigo);
    return [nextAsset, ...filtered].slice(0, 8);
}

function mergeWatchlist(current, incoming) {
    let merged = [...current];
    for (const asset of incoming) merged = upsertWatchlist(merged, asset);
    return merged.slice(0, 8);
}

function parseSymbols(value) {
    return value
        .split(",")
        .map((item) => sanitizeSymbol(item))
        .filter(Boolean)
        .filter((item, index, array) => array.indexOf(item) === index);
}

function sanitizeSymbol(value) {
    return value?.trim().toUpperCase() ?? "";
}

async function fetchJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const contentType = response.headers.get("content-type") ?? "";
    const payload = contentType.includes("application/json") ? await response.json() : null;

    if (!response.ok) {
        throw new Error(payload?.mensagem ?? "Não foi possível consultar agora. Tente de novo em instantes.");
    }
    return payload;
}

/* ---------- formatting ---------- */
function formatCurrency(value, currency) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
    const safeCurrency = currency || "USD";
    try {
        return new Intl.NumberFormat("pt-BR", { style: "currency", currency: safeCurrency, maximumFractionDigits: 2 }).format(Number(value));
    } catch {
        return `${safeCurrency} ${Number(value).toFixed(2)}`;
    }
}

function formatPercent(value) {
    const numericValue = Number(value ?? 0);
    const signal = numericValue > 0 ? "+" : "";
    return `${signal}${numericValue.toFixed(2).replace(".", ",")}%`;
}

function formatVariation(percentual, absoluto, currency) {
    const arrow = Number(percentual) > 0 ? "▲" : Number(percentual) < 0 ? "▼" : "";
    const signal = Number(absoluto) > 0 ? "+" : "";
    return `${arrow} ${formatPercent(percentual)} (${signal}${formatCurrency(absoluto, currency)}) no dia`.trim();
}

function formatCompactNumber(value) {
    return new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value ?? 0));
}

function formatDateTime(value) {
    return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function formatShortDate(value) {
    return value ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(value)) : "";
}

function formatLongDate(value) {
    return new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function getVariationClass(value) {
    const numericValue = Number(value ?? 0);
    if (numericValue > 0) return "positive";
    if (numericValue < 0) return "negative";
    return "neutral";
}

function safeJsonParse(value) {
    try {
        return value ? JSON.parse(value) : null;
    } catch {
        return null;
    }
}

function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}
