// Aba "Log de mudanças": cada mudança feita no tráfego (tabela baw_mudancas, RPC dash_baw_mudancas)
// e se ela está dando resultado. Mede com os mesmos dados da aba Tráfego (TR_DIA, ADS e vendas Hotmart rastreadas).
// Regras de avaliação:
//  - criação/teste: o próprio alvo depois da mudança. CPA real ≤ R$ 12 campeão, ≤ R$ 15 positivo, ≤ R$ 20 neutro, acima disso
//    (ou sem venda depois de R$ 30) negativo. Precisa de R$ 30 gastos para dar veredito.
//  - corte/orçamento/ajuste: compara o CPA real do alvo (ou da conta, se avaliar = conta) nos 3 dias antes com os dias depois.
//    Caiu 5%+ positivo, subiu 5%+ negativo, entre um e outro neutro.
let MUD = [];
function prepararMudancas(d) { MUD = Array.isArray(d) ? d : []; }

const MUD_TIPO = { criacao: "Criação", teste: "Teste", corte: "Corte", orcamento: "Orçamento", ajuste: "Ajuste" };
const MUD_VER = { campeao: ["Campeão", "mud-v--bom"], positivo: ["Positivo", "mud-v--bom"], neutro: ["Neutro", "mud-v--neutro"], negativo: ["Negativo", "mud-v--ruim"], aguardando: ["Aguardando dados", "mud-v--esp"] };
const diaBRT = (iso) => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const horaBRT = (iso) => new Date(new Date(iso).getTime() - 3 * 3600e3).getUTCHours();
const somaDiasM = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

function medirMud(m, ini, fim, vendas) {
  const alvo = (adId) => {
    const a = ADS.get(adId); if (!a) return false;
    if (m.avaliar === "conta") return /\[VENDA\]/i.test(a.campanha || "");
    if ((m.conjuntos || []).length) return m.conjuntos.includes(a.conjunto_id);
    return (m.campanhas || []).includes(a.campanha_id);
  };
  const o = { inv: 0, vendas: 0, insc: 0, dias: new Set() };
  for (const r of TR_DIA) if (r.dia >= ini && r.dia <= fim && alvo(r.ad)) { o.inv += r.inv; o.dias.add(r.dia); }
  for (const s of vendas) if (s.ad && s.v.dia >= ini && s.v.dia <= fim && alvo(s.ad)) { o.vendas++; if (inscritoDoLow(s.v)) o.insc++; }
  o.cpa = o.vendas ? o.inv / o.vendas : NaN; o.tx = o.vendas ? o.insc / o.vendas : NaN; o.cpl = o.insc ? o.inv / o.insc : NaN;
  return o;
}

function avaliarMud(m, vendas, hoje) {
  const d = diaBRT(m.em);
  const iniD = horaBRT(m.em) < 12 ? d : somaDiasM(d, 1), fimD = [somaDiasM(d, 7), hoje].sort()[0];
  const antes = medirMud(m, somaDiasM(d, -3), somaDiasM(d, -1), vendas);
  const depois = iniD <= fimD ? medirMud(m, iniD, fimD, vendas) : medirMud(m, "9999", "9999", vendas);
  depois.nDias = iniD <= fimD ? Math.round((Date.parse(fimD) - Date.parse(iniD)) / 864e5) + 1 : 0;
  depois.parcial = fimD === hoje;
  let ver = "aguardando", motivo = "";
  if (m.tipo === "criacao" || m.tipo === "teste") {
    if (depois.inv < 30) motivo = `só ${brl(depois.inv)} gastos até agora (precisa de R$ 30)`;
    else if (!depois.vendas) { ver = "negativo"; motivo = `${brl(depois.inv)} sem nenhuma venda`; }
    else { const c = depois.cpa; ver = c <= 12 ? "campeao" : c <= 15 ? "positivo" : c <= 20 ? "neutro" : "negativo";
      motivo = `CPA real ${brl(c)} ${c <= 12 ? "(meta ≤ R$ 12)" : c <= 15 ? "(abaixo do corte de R$ 15)" : c <= 20 ? "(acima do corte, ainda perto)" : "(bem acima do corte de R$ 15)"}`; }
  } else {
    if (antes.vendas < 5) motivo = `só ${antes.vendas} venda(s) rastreada(s) nos 3 dias antes: pouco para comparar`;
    else if (depois.inv < 30 || !depois.nDias) motivo = "ainda sem dias suficientes depois da mudança";
    else if (!depois.vendas) { ver = "negativo"; motivo = `${brl(depois.inv)} depois sem nenhuma venda`; }
    else { const delta = (depois.cpa - antes.cpa) / antes.cpa; ver = delta <= -0.05 ? "positivo" : delta >= 0.05 ? "negativo" : "neutro";
      motivo = `CPA real ${brl(antes.cpa)} → ${brl(depois.cpa)} (${delta > 0 ? "+" : ""}${Math.round(delta * 100)}%)`; }
  }
  return { antes, depois, ver, motivo };
}

function renderMudancas() {
  const el = $("#mud-lista"); if (!el) return;
  if (typeof TR_DIA === "undefined" || !ADS.size) { el.innerHTML = `<p class="t-nota">Sem dados de tráfego carregados.</p>`; return; }
  const vendas = vendasRastreadas(), hoje = diaBRT(new Date().toISOString());
  const nomeCamp = new Map([...ADS.values()].map((a) => [a.campanha_id, String(a.campanha || "").replace(/^\[MBP\]\[VENDA\]\s*/i, "")]));
  const nomeConj = new Map([...ADS.values()].map((a) => [a.conjunto_id, a.conjunto]));
  const linhas = MUD.map((m) => ({ m, r: avaliarMud(m, vendas, hoje) }));
  const cont = {}; for (const { r } of linhas) { const k = r.ver === "campeao" ? "positivo" : r.ver; cont[k] = (cont[k] || 0) + 1; }
  $("#mud-kpis").innerHTML = [
    kpi("Mudanças registradas", fmt(MUD.length), "desde 19/11"),
    kpi("Positivas", fmt(cont.positivo || 0), "melhoraram o CPA real ou ficaram abaixo do corte"),
    kpi("Negativas", fmt(cont.negativo || 0), "pioraram ou não venderam"),
    kpi("Neutras / aguardando", `${fmt(cont.neutro || 0)} / ${fmt(cont.aguardando || 0)}`, "sem diferença clara / poucos dados")
  ].join("");
  const bloco = (o, rot) => `<div class="mud-met"><span class="mud-met__rot">${rot}</span>
      <b>${isFinite(o.cpa) ? brl(o.cpa) : "—"}</b><span>CPA real</span>
      <i>${brl0(o.inv)} · ${fmt(o.vendas)} vendas</i>
      <i>${isFinite(o.tx) ? Math.round(o.tx * 100) + "% inscritos" : "— inscritos"}${isFinite(o.cpl) ? " · " + brl(o.cpl) + "/lead" : ""}</i></div>`;
  el.innerHTML = linhas.map(({ m, r }) => {
    const [vNome, vCls] = MUD_VER[r.ver];
    const alvo = (m.conjuntos || []).length ? `${m.conjuntos.length} conjunto(s): ${m.conjuntos.slice(0, 3).map((id) => esc(nomeConj.get(id) || id)).join(", ")}${m.conjuntos.length > 3 ? "…" : ""}`
      : (m.campanhas || []).map((id) => esc(nomeCamp.get(id) || id)).join(", ");
    const mede = m.avaliar === "conta" ? "mede a conta toda" : "mede o próprio alvo";
    const criacao = m.tipo === "criacao" || m.tipo === "teste";
    return `<article class="mud">
      <div class="mud__topo">
        <span class="mud__data">${dm(diaBRT(m.em))} ${String(horaBRT(m.em)).padStart(2, "0")}h</span>
        <span class="mud-tag mud-tag--${esc(m.tipo)}">${MUD_TIPO[m.tipo] || esc(m.tipo)}</span>
        ${m.origem === "usuaria" ? `<span class="mud-tag mud-tag--usuaria">feito por você</span>` : ""}
        <span class="mud-v ${vCls}">${vNome}</span>
      </div>
      <h3 class="mud__titulo">${esc(m.titulo)}</h3>
      ${m.detalhe ? `<p class="mud__txt">${esc(m.detalhe)}</p>` : ""}
      ${m.motivo ? `<p class="mud__txt mud__motivo">Por quê: ${esc(m.motivo)}</p>` : ""}
      <p class="mud__alvo">Alvo: ${alvo || "—"} · ${mede}</p>
      <div class="mud__comp">
        ${criacao ? "" : bloco(r.antes, "3 dias antes")}
        ${bloco(r.depois, r.depois.nDias ? `${criacao ? "Desde a criação" : "Depois"} · ${r.depois.nDias} dia(s)${r.depois.parcial ? " (hoje parcial)" : ""}` : "Depois · ainda sem dias")}
        <div class="mud-met mud-met--ver"><span class="mud-met__rot">Leitura</span><p>${esc(r.motivo)}</p></div>
      </div></article>`;
  }).join("") || `<p class="t-nota">Nenhuma mudança registrada ainda.</p>`;
}
