// Ponto de entrada em JavaScript para hospedagens que rodam `node server.js`
// (ex.: app Node.js da Hostinger). Carrega o tsx para executar o server.ts
// e liga o modo de producao, que serve o front-end ja compilado de dist/.
import { register } from "tsx/esm/api";

process.env.NODE_ENV ??= "production";
register();
await import("./server.ts");
