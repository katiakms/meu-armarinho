import { dados, modoTeste } from "./dados.js";

const $ = (s) => document.querySelector(s);
const TIPOS = { fio: "Fio", tinta: "Tinta", outro: "Outro" };
const TEXTOS = { nome: 80, marca: 60, cor: 40, fio: 40, espessura: 30, agulha: 30, lote: 40, notas: 500 };
let itens = [], filtro = "todos", editando = null;

function avisar(texto) {
  const a = $("#aviso");
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (a.hidden = true), 5000);
}

const ERROS = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/email-already-in-use": "Esse e-mail já tem conta.",
  "auth/weak-password": "A senha precisa de pelo menos 6 caracteres.",
  "auth/network-request-failed": "Sem internet. O primeiro acesso precisa de conexão.",
  "auth/invalid-email": "E-mail inválido.",
  "permission-denied": "Acesso negado. Confira as regras do Firestore.",
  QuotaExceededError: "O espaço do navegador está cheio. Tente sem foto.",
};
const falha = (e) => avisar(ERROS[e.code] || ERROS[e.name] || e.message);

// Garante formato e tamanho, inclusive de cópias restauradas.
function limpar(i) {
  const r = {
    id: /^[\w-]{1,60}$/.test(i.id) ? i.id : dados.novoId(),
    tipo: Object.hasOwn(TIPOS, i.tipo) ? i.tipo : "outro",
    tom: /^#[0-9a-f]{6}$/i.test(i.tom) ? i.tom : "",
    quantidade: Math.max(0, Number(i.quantidade) || 0),
    unidade: ["novelos", "unidades", "g", "m"].includes(i.unidade) ? i.unidade : "unidades",
  };
  for (const [k, max] of Object.entries(TEXTOS)) r[k] = String(i[k] ?? "").slice(0, max);
  return r;
}

const DESENHOS = {
  fio: (c) => `<circle cx="50" cy="52" r="32" fill="${c}"/><g fill="none" stroke="#4E3550" stroke-opacity=".35" stroke-width="2"><path d="M24 34Q55 45 68 80M36 24Q70 38 79 66M20 50Q42 58 48 83M25 70Q45 40 75 33M38 81Q55 55 82 49"/></g><path d="M70 75q12 16 24 8" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`,
  tinta: (c) => `<rect x="38" y="10" width="24" height="14" rx="3" fill="#4E3550"/><path d="M34 24h32l8 58q0 8-8 8H34q-8 0-8-8z" fill="${c}"/><rect x="34" y="46" width="32" height="24" rx="5" fill="#FFFDF8"/>`,
  outro: (c) => `<circle cx="50" cy="50" r="34" fill="${c}"/><g fill="#FFFDF8"><circle cx="40" cy="40" r="5"/><circle cx="60" cy="40" r="5"/><circle cx="40" cy="60" r="5"/><circle cx="60" cy="60" r="5"/></g>`,
};

function el(tag, props = {}, ...filhos) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
}

const normal = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function desenhar() {
  const termo = normal($("#busca").value);
  const lista = itens
    .filter((i) => filtro === "todos" || i.tipo === filtro)
    .filter((i) => normal([TIPOS[i.tipo], ...Object.keys(TEXTOS).map((k) => i[k])].join(" ")).includes(termo))
    .sort((a, b) => (a.nome || a.cor).localeCompare(b.nome || b.cor, "pt-BR"));
  $("#resumo").textContent = lista.length
    ? `${lista.length} ${lista.length === 1 ? "item" : "itens"} na prateleira`
    : itens.length ? "Nada encontrado." : "Seu armário está vazio. Guarde o primeiro item!";
  $("#itens").replaceChildren(...lista.map((i) => {
    const figura = i.foto
      ? el("img", { className: "figura", src: i.foto, alt: "" })
      : el("div", { innerHTML: `<svg class="figura" viewBox="0 0 100 100" aria-hidden="true">${DESENHOS[i.tipo](i.tom || "#e6ddd3")}</svg>` });
    const abrir = el("button", { className: "abrir", type: "button", onclick: () => editar(i) },
      figura,
      el("h3", { textContent: i.nome || i.cor || TIPOS[i.tipo] }),
      el("small", { textContent: [i.marca, i.fio, i.cor].filter(Boolean).join(" · ") }),
      el("small", { textContent: i.lote ? `Lote ${i.lote}` : "" }));
    const passo = (d) => el("button", {
      type: "button", textContent: d > 0 ? "+" : "−",
      ariaLabel: d > 0 ? "Aumentar quantidade" : "Diminuir quantidade",
      onclick: () => dados.salvar({ ...i, quantidade: Math.max(0, i.quantidade + d) }).catch(falha),
    });
    return el("li", {}, abrir, el("div", { className: "quantia" }, passo(-1), `${i.quantidade.toLocaleString("pt-BR")} ${i.unidade}`, passo(1)));
  }));
}

function filtros() {
  $("#filtros").replaceChildren(...Object.entries({ todos: "Tudo", ...TIPOS }).map(([k, v]) =>
    el("button", { type: "button", textContent: v, ariaPressed: String(filtro === k), onclick: () => { filtro = k; filtros(); desenhar(); } })));
}

const form = $("#form-item");
const soFio = () => {
  const temFio = ["fio"].includes(form.elements.tipo.value);
  document.querySelectorAll(".so-fio").forEach((e) => (e.hidden = !temFio));
  $("#outro-fio").hidden = !temFio || form.elements.fioOpcao.value !== "Outro";
};
const previa = () => { $("#previa").hidden = !foto; if (foto) $("#previa img").src = foto; };

function editar(item) {
  editando = item;
  form.reset();
  const v = item || { tipo: "fio", tom: "", quantidade: 1, unidade: "novelos" };
  for (const k of ["tipo", "tom", "quantidade", "unidade", ...Object.keys(TEXTOS)]) form.elements[k].value = v[k] ?? "";
  $("#titulo-editor").textContent = item ? "Editar item" : "Guardar item";
  $("#apagar").hidden = !item;
  const opcoes = [...form.elements.fioOpcao.options].map((o) => o.value);
  form.elements.fioOpcao.value = opcoes.includes(v.fio) ? v.fio : v.fio ? "Outro" : "";
  form.elements.temTom.checked = !!v.tom;
  if (!v.tom) form.elements.tom.value = "#ffffff";
  soFio();
  $("#editor").returnValue = "";
  $("#editor").showModal();
}

form.elements.tipo.append(...Object.entries(TIPOS).map(([k, v]) => new Option(v, k)));
form.elements.tipo.onchange = () => {
  soFio();
  if (!editando) form.elements.unidade.value = { fio: "novelos", tinta: "ml" }[form.elements.tipo.value] || "unidades";
};

form.elements.fioOpcao.onchange = () => {
  const opcao = form.elements.fioOpcao.value;
  form.elements.fio.value = opcao === "Outro" ? "" : opcao;
  soFio();
};

const CORES = {
  vermelho: "#d32f2f", vermelha: "#d32f2f", vinho: "#7b1f3a", coral: "#ff7f66",
  laranja: "#f57c00", amarelo: "#fdd835", amarela: "#fdd835", mostarda: "#d4a017",
  verde: "#43a047", "verde agua": "#8fd9c4", "verde menta": "#a8e6cf", "verde musgo": "#6b7b3a",
  azul: "#1e88e5", "azul marinho": "#1a2a5e", turquesa: "#26c6c6",
  roxo: "#7e57c2", roxa: "#7e57c2", lilas: "#c3a6e8", violeta: "#8e44ad",
  rosa: "#f48fb1", "rosa cha": "#d9a0a0", pink: "#e91e63",
  marrom: "#795548", bege: "#dcc7a1", creme: "#f5ead0", cru: "#e8dcc0",
  branco: "#ffffff", branca: "#ffffff", preto: "#212121", preta: "#212121",
  cinza: "#9e9e9e", dourado: "#c9a227", prata: "#bfc3c7",
};

function tomDaCor(nome) {
  const texto = ` ${normal(nome).replace(/[^a-z]+/g, " ")} `;
  // O nome mais longo ganha: "azul marinho" antes de "azul".
  const chave = Object.keys(CORES).sort((a, b) => b.length - a.length).find((c) => texto.includes(` ${c} `));
  if (!chave) return null;
  const mistura = / clar[oa] /.test(texto) ? 255 : / escur[oa] /.test(texto) ? 0 : null;
  if (mistura === null) return CORES[chave];
  return "#" + CORES[chave].slice(1).match(/../g)
    .map((h) => Math.round(parseInt(h, 16) * 0.6 + mistura * 0.4).toString(16).padStart(2, "0"))
    .join("");
}

form.elements.cor.oninput = () => {
  const tom = tomDaCor(form.elements.cor.value);
  if (tom) form.elements.tom.value = tom;
};

form.elements.cor.oninput = () => {
  const tom = tomDaCor(form.elements.cor.value);
  if (!tom) return;
  form.elements.tom.value = tom;
  form.elements.temTom.checked = true;
};
form.elements.tom.oninput = () => (form.elements.temTom.checked = true);

form.onsubmit = (e) => {
  if (e.submitter?.value !== "salvar") return;
  e.preventDefault();
  const campos = Object.fromEntries(new FormData(form));
  campos.tom = form.elements.temTom.checked ? campos.tom : "";
  const item = limpar({ ...editando, ...campos, id: editando?.id || dados.novoId() });
  dados.salvar(item).catch(falha);
  $("#editor").close();
  editando = null;
};

$("#apagar").onclick = () => {
  if (!confirm("Apagar este item?")) return;
  dados.apagar(editando.id).catch(falha);
  $("#editor").close();
};
$("#novo").onclick = () => editar(null);
$("#busca").oninput = desenhar;

$("#exportar").onclick = () => {
  const blob = new Blob([JSON.stringify(itens, null, 1)], { type: "text/plain" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "armarinho-copia.txt" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("#importar").onchange = async (ev) => {
  try {
    const lista = JSON.parse(await ev.target.files[0].text());
    if (!Array.isArray(lista)) throw 0;
    const prontos = lista.filter((i) => i && typeof i === "object").map(limpar);
    if (confirm(`Restaurar ${prontos.length} itens? Itens iguais serão substituídos.`)) dados.salvar(...prontos).catch(falha);
  } catch { avisar("Esse arquivo não é uma cópia válida."); }
  ev.target.value = "";
};

function status(pendente = false) {
  $("#status").textContent = modoTeste ? "Modo de teste: salvo só neste navegador"
    : !navigator.onLine ? "Sem internet: salvando no aparelho"
    : pendente ? "Sincronizando..." : "";
}
addEventListener("online", () => status());
addEventListener("offline", () => status());

if (!modoTeste) {
  const login = $("#form-login");
  const campos = () => [login.elements.email.value.trim(), login.elements.senha.value];
  login.onsubmit = (e) => { e.preventDefault(); dados.entrar(...campos()).catch(falha); };
  $("#criar").onclick = () => { if (login.reportValidity()) dados.criar(...campos()).catch(falha); };
  $("#esqueci").onclick = () => {
    if (!login.elements.email.reportValidity()) return;
    dados.recuperar(campos()[0]).then(() => avisar("Se houver conta, enviamos um e-mail.")).catch(falha);
  };
  $("#sair").onclick = () => dados.sair().catch(falha);
  $("#excluir-conta").onclick = () => {
    const senha = prompt("Isso apaga a conta e todos os itens. Digite sua senha para confirmar:");
    if (senha) dados.excluirConta(senha).catch(falha);
  };
  $("#sair").hidden = $("#excluir-conta").hidden = false;
}

filtros();
status();
dados.iniciar((logado) => {
  $("#entrada").hidden = logado;
  $("#armario").hidden = !logado;
  if (logado) dados.observar((novos, pendente) => { itens = novos.map(limpar); status(pendente); desenhar(); }, falha);
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
