/// <reference types="vite/client" />

declare module "pdfjs-dist/build/pdf.worker.min.mjs?url" {
  const workerUrl: string;
  export default workerUrl;
}

declare module "sql.js/dist/sql-wasm.wasm?url" {
  const wasmUrl: string;
  export default wasmUrl;
}
