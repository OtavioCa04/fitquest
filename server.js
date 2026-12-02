// Ponto de entrada em JavaScript para hospedagens que rodam `node server.js`
// (ex.: app Node.js da Hostinger). Carrega o tsx para executar o server.ts
// e liga o modo de producao, que serve o front-end ja compilado de dist/.
//
// Sem top-level await: o LiteSpeed da Hostinger carrega este arquivo com
// require(), que nao aceita modulos ESM com await no topo.
import { register } from "tsx/esm/api";

process.env.NODE_ENV ??= "production";
register();
import("./server.ts").catch((error) => {
  console.error("Falha ao iniciar o FitQuest:", error);
  process.exit(1);
});
