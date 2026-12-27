/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SERVER_URL: string;
}

declare module 'sql.js/dist/sql-asm.js' {
  export { default } from 'sql.js';
}
