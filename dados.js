// Camada de dados: Firebase quando configurado; localStorage no modo de teste.
import { firebaseConfig } from "./firebase-config.js";

export const modoTeste = !firebaseConfig.apiKey;

function local() {
  const CHAVE = "armarinho-teste";
  let itens = JSON.parse(localStorage.getItem(CHAVE) || "[]");
  let avisar = () => {};
  const gravar = (novos) => {
    localStorage.setItem(CHAVE, JSON.stringify(novos)); // lança erro se estiver cheio
    itens = novos;
    avisar(itens, false);
  };
  return {
    iniciar(aoEntrar) { aoEntrar(true); },
    observar(fn) { avisar = fn; fn(itens, false); },
    novoId: () => crypto.randomUUID(),
    async salvar(...lista) {
      const ids = new Set(lista.map((i) => i.id));
      gravar([...itens.filter((i) => !ids.has(i.id)), ...lista]);
    },
    async apagar(id) { gravar(itens.filter((i) => i.id !== id)); },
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
  let parar = () => {};
  let pendente = false;
  const colecao = () => F.collection(db, "usuarios", auth.currentUser.uid, "itens");
  const ref = (id) => F.doc(colecao(), id);
  // Remove a cópia local ao sair, para a próxima pessoa no aparelho não herdar os dados.
  async function limparAparelho() {
    parar();
    await F.terminate(db);
    await F.clearIndexedDbPersistence(db).catch(() => {});
    location.reload();
  }
  return {
    iniciar(aoEntrar) { A.onAuthStateChanged(auth, (u) => aoEntrar(!!u, u?.email)); },
    observar(fn, aoErrar) {
      parar();
      parar = F.onSnapshot(colecao(), { includeMetadataChanges: true }, (s) => {
        pendente = s.metadata.hasPendingWrites;
        fn(s.docs.map((d) => ({ ...d.data(), id: d.id })), pendente);
      }, aoErrar);
    },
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
    entrar: (e, s) => A.signInWithEmailAndPassword(auth, e, s),
    criar: (e, s) => A.createUserWithEmailAndPassword(auth, e, s),
    recuperar: (e) => A.sendPasswordResetEmail(auth, e),
    async sair() {
      if (pendente) throw new Error("Há mudanças não sincronizadas. Conecte à internet antes de sair.");
      parar();
      await A.signOut(auth);
      await limparAparelho();
    },
    async excluirConta(senha) {
      if (!navigator.onLine) throw new Error("É preciso estar online para excluir a conta.");
      if (pendente) throw new Error("Há mudanças não sincronizadas. Aguarde a sincronização antes de excluir a conta.");
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, senha));
      const docs = (await F.getDocsFromServer(colecao())).docs;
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
