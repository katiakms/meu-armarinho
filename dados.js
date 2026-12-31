// Camada de dados: Firebase quando configurado; localStorage no modo de teste.
import { firebaseConfig } from "./firebase-config.js";

export const modoTeste = !firebaseConfig.apiKey;

function local() {
  const CHAVE = "armarinho-teste";
  const CHAVE_COMPRAS = "armarinho-compras-teste";
  let itens = JSON.parse(localStorage.getItem(CHAVE) || "[]");
  let compras = JSON.parse(localStorage.getItem(CHAVE_COMPRAS) || "[]");
  let avisar = () => {};
  let avisarCompras = () => {};
  const gravar = (novos) => {
    localStorage.setItem(CHAVE, JSON.stringify(novos)); // lança erro se estiver cheio
    itens = novos;
    avisar(itens, false);
  };
  const gravarCompras = (novas) => {
    localStorage.setItem(CHAVE_COMPRAS, JSON.stringify(novas));
    compras = novas;
    avisarCompras(compras, false);
  };
  return {
    iniciar(aoEntrar) { aoEntrar(true); },
    observar(fn) { avisar = fn; fn(itens, false); },
    observarCompras(fn) { avisarCompras = fn; fn(compras, false); },
    novoId: () => crypto.randomUUID(),
    async salvar(...lista) {
      const ids = new Set(lista.map((i) => i.id));
      gravar([...itens.filter((i) => !ids.has(i.id)), ...lista]);
    },
    async apagar(id) { gravar(itens.filter((i) => i.id !== id)); },
    async salvarCompra(compra) {
      const indice = compras.findIndex((i) => i.id === compra.id);
      const novas = [...compras];
      if (indice < 0) novas.push(compra);
      else novas[indice] = compra;
      gravarCompras(novas);
    },
    async apagarCompra(id) { gravarCompras(compras.filter((i) => i.id !== id)); },
  };
}

async function nuvem() {
  const { initializeApp } = await import("./vendor/firebase-app.js");
  const A = await import("./vendor/firebase-auth.js");
  const F = await import("./vendor/firebase-firestore.js");
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  auth.languageCode = "pt-BR";
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });
  const paradas = { itens: () => {}, compras: () => {} };
  const pendentes = { itens: false, compras: false };
  const pendente = () => Object.values(pendentes).some(Boolean);
  const colecao = (tipo = "itens") => F.collection(db, "usuarios", auth.currentUser.uid, tipo);
  const ref = (id, tipo = "itens") => F.doc(colecao(tipo), id);
  function parar() {
    for (const tipo of Object.keys(paradas)) {
      paradas[tipo]();
      paradas[tipo] = () => {};
      pendentes[tipo] = false;
    }
  }
  function observar(tipo, fn, aoErrar) {
    paradas[tipo]();
    paradas[tipo] = F.onSnapshot(colecao(tipo), { includeMetadataChanges: true }, (s) => {
      pendentes[tipo] = s.metadata.hasPendingWrites;
      fn(s.docs.map((d) => ({ ...d.data(), id: d.id })), pendente());
    }, aoErrar);
  }
  // Remove a cópia local ao sair, para a próxima pessoa no aparelho não herdar os dados.
  async function limparAparelho() {
    parar();
    await F.terminate(db);
    await F.clearIndexedDbPersistence(db).catch(() => {});
    location.reload();
  }
  return {
    iniciar(aoEntrar) {
      A.onAuthStateChanged(auth, (u) => {
        if (!u) parar();
        aoEntrar(!!u, u?.email);
      });
    },
    observar: (fn, aoErrar) => observar("itens", fn, aoErrar),
    observarCompras: (fn, aoErrar) => observar("compras", fn, aoErrar),
    novoId: () => F.doc(colecao()).id,
    // Offline, a Promise só termina quando o servidor confirmar: a tela não deve esperar por ela.
    salvar(...lista) {
      const lotes = [];
      for (let i = 0; i < lista.length; i += 20) {
        const lote = F.writeBatch(db);
        lista.slice(i, i + 20).forEach(({ id, ...dados }) => lote.set(ref(id), dados));
        lotes.push(lote.commit());
      }
      return Promise.all(lotes);
    },
    apagar: (id) => F.deleteDoc(ref(id)),
    salvarCompra: ({ id, ...compra }) => F.setDoc(ref(id, "compras"), compra),
    apagarCompra: (id) => F.deleteDoc(ref(id, "compras")),
    entrar: (e, s) => A.signInWithEmailAndPassword(auth, e, s),
    criar: (e, s) => A.createUserWithEmailAndPassword(auth, e, s),
    recuperar: (e) => A.sendPasswordResetEmail(auth, e),
    async sair() {
      if (pendente()) throw new Error("Há mudanças não sincronizadas. Conecte à internet antes de sair.");
      parar();
      await A.signOut(auth);
      await limparAparelho();
    },
    async excluirConta(senha) {
      if (!navigator.onLine) throw new Error("É preciso estar online para excluir a conta.");
      if (pendente()) throw new Error("Há mudanças não sincronizadas. Aguarde a sincronização antes de excluir a conta.");
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, senha));
      const resultados = await Promise.all(["itens", "compras"].map((tipo) => F.getDocsFromServer(colecao(tipo))));
      const docs = resultados.flatMap((resultado) => resultado.docs);
      try {
        for (let i = 0; i < docs.length; i += 400) {
          const lote = F.writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => lote.delete(d.ref));
          await lote.commit();
        }
        await A.deleteUser(u);
      } catch (e) {
        throw new Error(`Não foi possível concluir a exclusão. Alguns itens podem ter sido apagados. ${e.message}`);
      }
      await limparAparelho();
    },
  };
}

export const dados = modoTeste ? local() : await nuvem();
