import { dados, modoTeste } from "./dados.js";

const $ = (s) => document.querySelector(s);
const TIPOS = { fio: "Fios", tinta: "Tintas", tecido: "Tecidos", outro: "Outros" };
const UNIDADES = { "": "--", novelos: "Novelo", unidades: "Unidade", g: "Gramas", m: "Metros" };
const UNIDADES_POR_TIPO = {
  fio: ["novelos", "m"],
  tinta: ["unidades"],
  tecido: ["m"],
  outro: ["novelos", "unidades", "g", "m"],
};
const MAX_FOTO = 160000;
const TEXTOS = { nome: 80, marca: 60, cor: 40, fio: 40, espessura: 30, agulha: 30, lote: 40, notas: 500 };
let itens = [], compras = [], filtro = "todos", editando = null;
let foto = "", processamentoFoto = 0;
let versaoSessao = 0;

function avisar(texto) {
  const a = $("#aviso");
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (a.hidden = true), 5000);
}

const ERROS = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/wrong-password": "Senha incorreta.",
  "auth/email-already-in-use": "Esse e-mail já tem conta.",
  "auth/weak-password": "A senha precisa de pelo menos 6 caracteres.",
  "auth/too-many-requests": "Muitas tentativas ou atividade incomum. Aguarde um tempo e tente novamente.",
  "auth/network-request-failed": "Sem internet. O primeiro acesso precisa de conexão.",
  "auth/invalid-email": "E-mail inválido.",
  "permission-denied": "Acesso negado. Confira as regras do Firestore.",
  QuotaExceededError: "O espaço do navegador está cheio. Libere espaço e tente novamente.",
};
const mensagemErro = (e) => ERROS[e.code] || ERROS[e.name] || e.message;
const falha = (e) => avisar(mensagemErro(e));

// Garante formato e tamanho dos dados.
function limpar(i) {
  const r = {
    id: /^[\w-]{1,60}$/.test(i.id) ? i.id : dados.novoId(),
    tipo: Object.hasOwn(TIPOS, i.tipo) ? i.tipo : "outro",
    tom: /^#[0-9a-f]{6}$/i.test(i.tom) ? i.tom : "",
    quantidade: Math.max(0, Number(i.quantidade) || 0),
    unidade: Object.hasOwn(UNIDADES, i.unidade) ? i.unidade : "",
  };
  for (const [k, max] of Object.entries(TEXTOS)) r[k] = String(i[k] ?? "").slice(0, max);
  if (i.foto) {
    if (typeof i.foto === "string" && i.foto.length <= MAX_FOTO && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(i.foto)) r.foto = i.foto;
    else avisar("Não foi possível carregar a foto de um item.");
  }
  return r;
}

const DESENHOS = {
  fio: (c) => `<circle cx="50" cy="52" r="32" fill="${c}"/><g fill="none" stroke="#4E3550" stroke-opacity=".35" stroke-width="2"><path d="M24 34Q55 45 68 80M36 24Q70 38 79 66M20 50Q42 58 48 83M25 70Q45 40 75 33M38 81Q55 55 82 49"/></g><path d="M70 75q12 16 24 8" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`,
  tinta: (c) => `<rect x="38" y="10" width="24" height="14" rx="3" fill="#4E3550"/><path d="M34 24h32l8 58q0 8-8 8H34q-8 0-8-8z" fill="${c}"/><rect x="34" y="46" width="32" height="24" rx="5" fill="#FFFDF8"/>`,
  tecido: (c) => `<path d="M22 22h48l10 12v44H30L20 66V30q0-8 8-8z" fill="${c}"/><path d="M30 22v44q0 12-10 0M30 66h50M42 34h27M42 43h27M42 52h27" fill="none" stroke="#4E3550" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/>`,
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
    return el("li", {}, abrir, el("div", { className: "quantia" }, passo(-1), [i.quantidade.toLocaleString("pt-BR"), i.unidade].filter(Boolean).join(" "), passo(1)));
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
const previa = () => {
  $("#previa").hidden = !foto;
  if (foto) $("#previa img").src = foto;
  else $("#previa img").removeAttribute("src");
};

async function prepararFoto(arquivo) {
  if (!arquivo.type.startsWith("image/") || arquivo.type === "image/svg+xml") throw new Error("Escolha um arquivo de imagem compatível.");
  if (arquivo.size > 15 * 1024 * 1024) throw new Error("Escolha uma foto de até 15 MB.");
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    imagem.src = url;
    try { await imagem.decode(); }
    catch { throw new Error("Não foi possível abrir esta imagem. Tente outra."); }
    if (!imagem.naturalWidth || !imagem.naturalHeight || imagem.naturalWidth * imagem.naturalHeight > 40000000) {
      throw new Error("As dimensões da foto são grandes demais.");
    }
    const escala = Math.min(1, 600 / Math.max(imagem.naturalWidth, imagem.naturalHeight));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(imagem.naturalWidth * escala));
    tela.height = Math.max(1, Math.round(imagem.naturalHeight * escala));
    const contexto = tela.getContext("2d");
    if (!contexto) throw new Error("Não foi possível preparar a foto neste navegador.");
    let resultado;
    do {
      contexto.fillStyle = "#fff";
      contexto.fillRect(0, 0, tela.width, tela.height);
      contexto.drawImage(imagem, 0, 0, tela.width, tela.height);
      resultado = tela.toDataURL("image/jpeg", 0.75);
      if (!resultado.startsWith("data:image/jpeg;base64,")) throw new Error("Não foi possível preparar a foto neste navegador.");
      if (resultado.length <= MAX_FOTO) return resultado;
      tela.width = Math.max(1, Math.floor(tela.width * 0.8));
      tela.height = Math.max(1, Math.floor(tela.height * 0.8));
    } while (tela.width > 1 && tela.height > 1);
    throw new Error("Não foi possível reduzir esta foto. Tente outra imagem.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function atualizarUnidades(unidade, preservarAnterior = false) {
  const campo = form.elements.unidade;
  const permitidas = UNIDADES_POR_TIPO[form.elements.tipo.value];
  campo.replaceChildren(...["", ...permitidas].map((valor) => new Option(UNIDADES[valor], valor)));
  if (preservarAnterior && unidade && !permitidas.includes(unidade)) {
    const anterior = new Option(`${UNIDADES[unidade]} (anterior; escolha outra)`, unidade);
    anterior.disabled = true;
    campo.add(anterior);
    campo.value = unidade;
    campo.setCustomValidity("Escolha uma unidade válida para este material.");
  } else {
    campo.value = permitidas.includes(unidade) ? unidade : "";
    campo.setCustomValidity("");
  }
}

function editar(item) {
  editando = item;
  form.reset();
  foto = item?.foto || "";
  $("#erro-foto").hidden = true;
  previa();
  const v = item || { tipo: "fio", tom: "", quantidade: 1, unidade: "" };
  for (const k of ["tipo", "tom", "quantidade", ...Object.keys(TEXTOS)]) form.elements[k].value = v[k] ?? "";
  atualizarUnidades(v.unidade, true);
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
  atualizarUnidades(form.elements.unidade.value);
};
form.elements.unidade.onchange = () => atualizarUnidades(form.elements.unidade.value);

const entradasFoto = [$("#foto-camera"), $("#foto-arquivo")];
$("#tirar-foto").onclick = () => entradasFoto[0].click();
$("#escolher-foto").onclick = () => entradasFoto[1].click();
const selecionarFoto = async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  const processamento = ++processamentoFoto;
  $("#guardar-item").disabled = true;
  $("#erro-foto").hidden = true;
  $("#status-foto").textContent = "Preparando foto...";
  $("#status-foto").hidden = false;
  try {
    const novaFoto = await prepararFoto(arquivo);
    if (processamento !== processamentoFoto) return;
    foto = novaFoto;
    previa();
  } catch (erro) {
    if (processamento !== processamentoFoto) return;
    $("#erro-foto").textContent = erro.message || "Não foi possível abrir esta imagem. Tente outra.";
    $("#erro-foto").hidden = false;
  } finally {
    if (processamento === processamentoFoto) {
      $("#guardar-item").disabled = false;
      $("#status-foto").hidden = true;
      e.target.value = "";
    }
  }
};
entradasFoto.forEach((entrada) => (entrada.onchange = selecionarFoto));
$("#remover-foto").onclick = () => {
  processamentoFoto++;
  foto = "";
  entradasFoto.forEach((entrada) => (entrada.value = ""));
  $("#guardar-item").disabled = false;
  $("#status-foto").hidden = true;
  $("#erro-foto").hidden = true;
  previa();
};
$("#editor").addEventListener("close", () => {
  processamentoFoto++;
  $("#guardar-item").disabled = false;
  $("#status-foto").hidden = true;
});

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
  const item = limpar({ ...editando, ...campos, foto, id: editando?.id || dados.novoId() });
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

let sincronizando = false;
function status(pendente = sincronizando) {
  sincronizando = pendente;
  $("#status").textContent = modoTeste ? "Modo de teste: salvo só neste navegador"
    : !navigator.onLine ? "Sem internet: salvando no aparelho"
    : pendente ? "Sincronizando..." : "";
}
addEventListener("online", () => status());
addEventListener("offline", () => status());

const menu = $("#menu-lateral");
const botaoMenu = $("#botao-menu");
const painelMenu = $("#painel-menu");
let menuFixado = false;
function mostrarMenu(aberto) {
  menu.classList.toggle("aberto", aberto);
  botaoMenu.setAttribute("aria-expanded", String(aberto));
  painelMenu.hidden = !aberto;
}
function fecharMenu() {
  menuFixado = false;
  mostrarMenu(false);
}

menu.addEventListener("pointerenter", (e) => {
  if (e.pointerType === "mouse") mostrarMenu(true);
});
menu.addEventListener("pointerleave", (e) => {
  if (e.pointerType === "mouse" && !menuFixado && !painelMenu.contains(document.activeElement)) fecharMenu();
});
botaoMenu.onclick = () => {
  menuFixado = !menuFixado;
  mostrarMenu(menuFixado);
};
menu.addEventListener("focusout", (e) => {
  if (!menu.contains(e.relatedTarget)) fecharMenu();
});
document.addEventListener("click", (e) => {
  if (!menu.contains(e.target)) fecharMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && botaoMenu.getAttribute("aria-expanded") === "true") {
    fecharMenu();
    botaoMenu.focus();
  }
});

function mostrarPagina(pagina) {
  for (const id of ["armario", "conta", "compras", "conversor", "calculadora"]) $(`#${id}`).hidden = id !== pagina;
  fecharMenu();
}
$("#abrir-conta").hidden = modoTeste;
$("#abrir-conta").onclick = () => {
  mostrarPagina("conta");
  $("#titulo-conta").focus();
};
$("#abrir-armario").onclick = () => {
  mostrarPagina("armario");
  $("#busca").focus();
};
$("#abrir-compras").onclick = () => {
  mostrarPagina("compras");
  $("#nome-compra").focus();
};
$("#abrir-conversor").onclick = () => {
  mostrarPagina("conversor");
  $("#medida-valor").focus();
};
$("#abrir-calculadora").onclick = () => {
  mostrarPagina("calculadora");
  $("#preco-materiais").focus();
};

const MEDIDAS = {
  comprimento: {
    m: ["Metros (m)", 1], cm: ["Centímetros (cm)", 0.01], mm: ["Milímetros (mm)", 0.001],
    km: ["Quilômetros (km)", 1000], in: ["Polegadas (in)", 0.0254], ft: ["Pés (ft)", 0.3048],
    yd: ["Jardas (yd)", 0.9144], mi: ["Milhas (mi)", 1609.344],
  },
  peso: { g: ["Gramas (g)", 1], kg: ["Quilogramas (kg)", 1000], oz: ["Onças (oz)", 28.349523125], lb: ["Libras (lb)", 453.59237] },
};
const medidaTipo = $("#medida-tipo");
const medidaValor = $("#medida-valor");
const medidaDe = $("#medida-de");
const medidaPara = $("#medida-para");

function converterMedida() {
  const resultado = $("#medida-resultado");
  const texto = medidaValor.value.trim();
  if (!texto) {
    resultado.textContent = "Digite um valor para converter.";
    return;
  }
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(texto)) {
    resultado.textContent = "Digite um valor válido igual ou maior que zero.";
    return;
  }
  const unidades = MEDIDAS[medidaTipo.value];
  const valor = Number(texto.replace(",", "."));
  const convertido = valor * (unidades[medidaDe.value][1] / unidades[medidaPara.value][1]);
  if (!Number.isFinite(convertido) || (valor === 0 && /[1-9]/.test(texto)) || (valor !== 0 && convertido === 0)) {
    resultado.textContent = "Valor fora do intervalo permitido.";
    return;
  }
  resultado.textContent = `${convertido.toLocaleString("pt-BR", { maximumSignificantDigits: 12 })} ${medidaPara.value}`;
}

function atualizarMedidas() {
  const unidades = Object.entries(MEDIDAS[medidaTipo.value]);
  for (const campo of [medidaDe, medidaPara]) {
    campo.replaceChildren(...unidades.map(([sigla, [nome]]) => new Option(nome, sigla)));
  }
  medidaPara.selectedIndex = 1;
  converterMedida();
}
medidaTipo.onchange = atualizarMedidas;
medidaValor.oninput = converterMedida;
medidaDe.onchange = medidaPara.onchange = converterMedida;
atualizarMedidas();

const camposPreco = {
  materiais: $("#preco-materiais"), despesas: $("#preco-despesas"),
  horas: $("#preco-horas"), hora: $("#preco-hora"), percentual: $("#preco-percentual"),
};
function lerDecimal(campo, casas) {
  const texto = campo.value.trim();
  if (!texto) return 0n;
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(texto)) return null;
  const [inteiro, fracao = ""] = texto.replace(",", ".").split(".");
  if (fracao.length > casas) return null;
  return BigInt(inteiro || "0") * (10n ** BigInt(casas)) + BigInt(fracao.padEnd(casas, "0"));
}
const arredondar = (valor, divisor) => (valor + divisor / 2n) / divisor;
const reais = (centavos) => `R$ ${(centavos / 100n).toLocaleString("pt-BR")},${String(centavos % 100n).padStart(2, "0")}`;

function calcularPreco() {
  const valores = Object.fromEntries(Object.entries(camposPreco).map(([nome, campo]) => {
    const valor = lerDecimal(campo, nome === "horas" || nome === "percentual" ? 4 : 2);
    if (valor === null) campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
    return [nome, valor];
  }));
  const invalido = Object.values(valores).some((valor) => valor === null);
  $("#erro-preco").hidden = !invalido;
  $("#resumo-preco").hidden = invalido;
  if (invalido) {
    $("#erro-preco").textContent = "Use números não negativos: até duas casas decimais para valores e quatro para horas e lucro.";
    return;
  }
  const maoDeObra = arredondar(valores.horas * valores.hora, 10000n);
  const custo = valores.materiais + valores.despesas + maoDeObra;
  const lucro = arredondar(custo * valores.percentual, 1000000n);
  $("#preco-mao-obra").textContent = reais(maoDeObra);
  $("#preco-custo").textContent = reais(custo);
  $("#preco-lucro").textContent = reais(lucro);
  $("#preco-sugerido").textContent = reais(custo + lucro);
}
Object.values(camposPreco).forEach((campo) => (campo.oninput = calcularPreco));
calcularPreco();

function desenharCompras() {
  const lista = $("#lista-compras");
  const focoAtual = document.activeElement;
  const linhaAtiva = focoAtual.closest("#lista-compras li");
  const idAtivo = linhaAtiva?.dataset.id;
  let novoFoco;
  $("#resumo-compras").textContent = compras.length ? "" : "Sua lista está vazia.";
  const linhas = compras.map((compra) => {
    const marcar = el("input", {
      type: "checkbox", checked: compra.comprado,
      onchange: (e) => {
        dados.salvarCompra({ ...compra, comprado: e.target.checked }).catch((erro) => {
          e.target.checked = compra.comprado;
          falha(erro);
        });
      },
    });
    const nome = el("label", { className: compra.comprado ? "comprado" : "" }, marcar, el("span", { textContent: compra.nome }));
    const remover = el("button", {
      className: "link", type: "button", textContent: "Remover",
      ariaLabel: `Remover ${compra.nome}`,
      onclick: () => dados.apagarCompra(compra.id).catch(falha),
    });
    const linha = el("li", {}, nome, remover);
    linha.dataset.id = compra.id;
    if (compra.id === idAtivo) novoFoco = focoAtual === linhaAtiva.querySelector("input") ? marcar : remover;
    return linha;
  });
  lista.replaceChildren(...linhas);
  if (linhaAtiva && !$("#compras").hidden) (novoFoco || $("#nome-compra")).focus({ preventScroll: true });
}

$("#form-compra").onsubmit = (e) => {
  e.preventDefault();
  const campo = $("#nome-compra");
  const nome = campo.value.trim();
  if (!nome) {
    campo.setCustomValidity("Digite o nome do item.");
    campo.reportValidity();
    campo.setCustomValidity("");
    return;
  }
  const compra = { id: dados.novoId(), nome, comprado: false };
  const sessao = versaoSessao;
  campo.value = "";
  dados.salvarCompra(compra).catch((erro) => {
    if (sessao !== versaoSessao) return;
    if (!campo.value) campo.value = nome;
    falha(erro);
  });
  campo.focus();
};

if (!modoTeste) {
  const login = $("#form-login");
  const exclusao = $("#confirmar-exclusao");
  const formExclusao = $("#form-exclusao");
  let excluindo = false;
  const campos = () => [login.elements.email.value.trim(), login.elements.senha.value];
  login.onsubmit = (e) => { e.preventDefault(); dados.entrar(...campos()).catch(falha); };
  $("#criar").onclick = () => { if (login.reportValidity()) dados.criar(...campos()).catch(falha); };
  $("#esqueci").onclick = () => {
    if (!login.elements.email.reportValidity()) return;
    dados.recuperar(campos()[0]).then(() => avisar("Se houver conta, enviamos um e-mail.")).catch(falha);
  };
  $("#sair").onclick = async () => {
    $("#sair").disabled = true;
    try { await dados.sair(); }
    catch (e) { falha(e); }
    finally { $("#sair").disabled = false; }
  };
  $("#excluir-conta").onclick = () => exclusao.showModal();
  $("#cancelar-exclusao").onclick = () => exclusao.close();
  exclusao.addEventListener("cancel", (e) => { if (excluindo) e.preventDefault(); });
  exclusao.addEventListener("close", () => {
    formExclusao.reset();
    $("#erro-exclusao").hidden = true;
  });
  formExclusao.onsubmit = async (e) => {
    e.preventDefault();
    excluindo = true;
    $("#erro-exclusao").hidden = true;
    formExclusao.querySelectorAll("button").forEach((botao) => (botao.disabled = true));
    try { await dados.excluirConta(formExclusao.elements.senha.value); }
    catch (erro) {
      $("#erro-exclusao").textContent = mensagemErro(erro);
      $("#erro-exclusao").hidden = false;
    }
    finally {
      excluindo = false;
      formExclusao.querySelectorAll("button").forEach((botao) => (botao.disabled = false));
    }
  };
}

filtros();
status();
dados.iniciar((logado, email) => {
  versaoSessao++;
  $("#entrada").hidden = logado;
  $("#armario").hidden = !logado;
  $("#conta").hidden = true;
  $("#compras").hidden = true;
  $("#conversor").hidden = true;
  $("#calculadora").hidden = true;
  menu.hidden = !logado;
  fecharMenu();
  $("#email-conta").textContent = email || "";
  if (!logado && $("#confirmar-exclusao").open) $("#confirmar-exclusao").close();
  if (logado) {
    dados.observar((novos, pendente) => { itens = novos.map(limpar); status(pendente); desenhar(); }, falha);
    dados.observarCompras((novas, pendente) => { compras = novas; status(pendente); desenharCompras(); }, falha);
  } else {
    compras = [];
    $("#form-compra").reset();
    Object.values(camposPreco).forEach((campo) => (campo.value = ""));
    calcularPreco();
    desenharCompras();
    status(false);
  }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
