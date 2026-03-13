# DashPack Browser WASM

Projeto web separado para rodar via XAMPP.

## Como testar

1. Gere o `.wasm` com `npm install` e `npm run build:wasm`.
2. Edite `config.js` e defina `dashpackKey`.
3. Copie a pasta `browser-wasm` para o `htdocs` do XAMPP.
4. Acesse `http://localhost/browser-wasm/`.
5. Use `pack.html` para empacotar e `open.html` para abrir o pacote.

## Como preparar a pasta para empacotamento

Estrutura recomendada:

```text
meu-dashboard/
  index.html
  styles.css
  app.js
  assets/
    logo.png
```

Regras:

- `index.html` deve existir na raiz
- todos os arquivos referenciados devem estar dentro da pasta selecionada
- não use caminhos `..` ou absolutos do disco
- mantenha imports, `src` e `href` coerentes com a estrutura
- caminhos duplicados não são aceitos

## Observações

- Este projeto usa `Service Worker`, então precisa rodar em `http://localhost/...` ou outro host HTTP.
- Este projeto usa `config.js` para fornecer a chave do pacote no cliente.
- O fluxo usa `Web Worker` para empacotamento e abertura sem travar a UI.
- O preview abre em nova guia.
- O cache local usa `IndexedDB` com expiracao automatica de sessoes.
- O fluxo é pensado para navegador moderno com `CompressionStream`, `DecompressionStream`, `Web Crypto`, `IndexedDB`, `Service Worker` e `Worker`.

## Build do WASM

```powershell
npm install
npm run build:wasm
```

## Limites atuais

- ate `2000` arquivos por pacote
- ate `128 MB` de payload total antes da compressao
- limpeza automatica de sessoes locais apos `6` horas

## SQLite no dashboard

O preview expõe uma API global para bancos SQLite empacotados:

```js
const rows = await window.DashPack.sqlite.query(
  "db.sqlite",
  "SELECT * FROM sales LIMIT 20"
);
```

Tambem e possivel abrir e reutilizar o handle:

```js
const db = await window.DashPack.sqlite.open("db.sqlite");
const tables = db.tables();
const summary = db.query("SELECT * FROM summary");
db.close();
```

Faixas praticas para SQLite:

- melhor experiencia: bancos entre `30 MB` e `60 MB`
- acima disso o consumo de memoria cresce bastante porque o banco e carregado em WASM
