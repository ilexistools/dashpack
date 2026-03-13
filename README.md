# DashPack

Produto para empacotar e executar dashboards estáticos em duas modalidades:

- web em `browser-wasm/`
- desktop com Electron em `desktop/`

O projeto ativo está em [browser-wasm](/f:/workspace_coped/DASH-PACK/browser-wasm).
O shell desktop está em [desktop](/f:/workspace_coped/DASH-PACK/desktop).

## Visao geral

O fluxo web faz o seguinte:

- seleciona uma pasta com os arquivos do dashboard
- valida a estrutura e os caminhos
- serializa os arquivos em um payload binario
- comprime com `gzip`
- criptografa com `AES-256-GCM`
- gera um arquivo unico `.dashpack`
- reabre o pacote no navegador
- valida o cabecalho com `WASM`
- verifica integridade com `SHA-256`
- descriptografa e descomprime
- publica os arquivos em memoria com `IndexedDB + Service Worker`
- abre o preview do dashboard em nova guia

## Estrutura do projeto

```text
browser-wasm/
  index.html
  pack.html
  open.html
  pack.js
  open.js
  crypto-worker.js
  preview-shell.html
  preview-shell.js
  sw.js
  config.js
  styles.css
  favicon.svg
  examples/
  lib/
  wasm/
  vendor/
```

## Requisitos

- XAMPP ou outro servidor HTTP local
- navegador moderno com suporte a:
  - `Web Crypto`
  - `CompressionStream` e `DecompressionStream`
  - `Service Worker`
  - `IndexedDB`
  - `Web Worker`
- Node.js para gerar o `.wasm`

## Como preparar os arquivos para empacotamento

A pasta selecionada no navegador deve representar a raiz logica do dashboard.

Estrutura recomendada:

```text
meu-dashboard/
  index.html
  styles.css
  app.js
  assets/
    logo.png
    charts/
      sales.json
```

Regras praticas:

- `index.html` deve existir na raiz logica do pacote
- caminhos devem ser relativos e normais, sem `..`, `.` ou barras invertidas problemáticas
- arquivos referenciados no HTML, CSS e JS devem existir dentro da mesma pasta selecionada
- prefira assets locais, não caminhos absolutos do disco
- se usar subpastas, mantenha os imports/links coerentes com a estrutura
- evite nomes duplicados com mesmo caminho relativo

Exemplos validos:

```html
<link rel="stylesheet" href="styles.css">
<script src="app.js"></script>
<img src="assets/logo.png" alt="">
```

Exemplos que devem ser evitados:

```html
<script src="C:\meu-projeto\app.js"></script>
<img src="../fora-do-pacote/logo.png" alt="">
```

Exemplo pronto no repositório:

- [browser-wasm/examples/sample-dashboard](/f:/workspace_coped/DASH-PACK/browser-wasm/examples/sample-dashboard)

## Como rodar localmente

### 1. Gerar o modulo WASM

No diretório [browser-wasm](/f:/workspace_coped/DASH-PACK/browser-wasm):

```powershell
npm install
npm run build:wasm
```

Isso gera [browser-wasm/wasm/dashpack_core.wasm](/f:/workspace_coped/DASH-PACK/browser-wasm/wasm/dashpack_core.wasm).

### 2. Ajustar a chave em `config.js`

Edite [browser-wasm/config.js](/f:/workspace_coped/DASH-PACK/browser-wasm/config.js):

```js
window.DASHPACK_CONFIG = {
  dashpackKey: "sua-chave-fixa"
};
```

Importante:

- isso remove a necessidade de digitar senha na tela
- essa chave fica disponível no cliente
- serve para simplicidade operacional, não para segurança forte

### 3. Copiar para o XAMPP

Copie a pasta [browser-wasm](/f:/workspace_coped/DASH-PACK/browser-wasm) inteira para o `htdocs`.

Exemplo esperado:

```text
C:\xampp\htdocs\browser-wasm\
  index.html
  pack.html
  open.html
  pack.js
  open.js
  crypto-worker.js
  preview-shell.html
  preview-shell.js
  sw.js
  config.js
  lib\
  vendor\
  wasm\
```

### 4. Abrir no navegador

Abra:

```text
http://localhost/browser-wasm/
```

## Desktop com Electron

No diretório [desktop](/f:/workspace_coped/DASH-PACK/desktop):

```powershell
npm install
npm run start
```

Para gerar `.exe`:

```powershell
npm run dist
```

### 5. Se houver cache antigo

Como o projeto usa `Service Worker`, depois de atualizar arquivos faça:

1. abrir DevTools
2. ir em `Application > Service Workers`
3. clicar em `Unregister`
4. limpar o site data
5. fazer hard refresh

## Interfaces

- [browser-wasm/index.html](/f:/workspace_coped/DASH-PACK/browser-wasm/index.html): página inicial com navegação
- [browser-wasm/pack.html](/f:/workspace_coped/DASH-PACK/browser-wasm/pack.html): interface exclusiva para empacotar
- [browser-wasm/open.html](/f:/workspace_coped/DASH-PACK/browser-wasm/open.html): interface exclusiva para abrir pacote

## Como empacotar

1. Acesse `http://localhost/browser-wasm/pack.html`.
2. Clique no seletor de pasta.
3. Escolha a pasta raiz do dashboard.
4. Clique em `Gerar .dashpack`.
5. A chave definida em `config.js` será usada automaticamente.
6. O navegador fará validação, compressão, criptografia e download do arquivo final.

## Como abrir e testar um pacote

1. Acesse `http://localhost/browser-wasm/open.html`.
2. Selecione o arquivo `.dashpack`.
3. Clique em `Abrir em nova guia`.
4. A mesma chave definida em `config.js` será usada automaticamente.
5. O preview será carregado em uma nova guia.

## Como empacotar dashboards corretamente

1. Coloque `index.html` na raiz lógica da pasta.
2. Escolha a pasta raiz do dashboard.
2. Inclua todos os arquivos referenciados por HTML, CSS e JS dentro da mesma pasta.
3. Use caminhos relativos normais, sem `..` e sem caminhos absolutos do disco.
4. Se usar `db.sqlite` ou `*.db`, mantenha o arquivo dentro da pasta empacotada.

## SQLite no navegador

O runtime web agora suporta abertura real de bancos SQLite empacotados via `sql.js` em WASM.

Arquivos reconhecidos como banco:

- `*.sqlite`
- `*.db`

Dentro do dashboard, a API global disponível é:

```js
window.DashPack
window.DashPack.listFiles()
window.DashPack.listDatabases()
window.DashPack.getFileText("assets/config.json")
window.DashPack.getFileBytes("db.sqlite")
```

API SQLite:

```js
const rows = await window.DashPack.sqlite.query(
  "db.sqlite",
  "SELECT * FROM sales ORDER BY created_at DESC LIMIT 10"
);

const db = await window.DashPack.sqlite.open("db.sqlite");
const tables = db.tables();
const result = db.query("SELECT category, total FROM summary");
db.close();
```

Observações:

- o banco só é aberto quando solicitado pelo dashboard
- cada banco aberto é carregado em memória WASM
- consultas muito grandes ainda consomem bastante memória
- para uso pesado de analytics, prefira consultas paginadas ou tabelas agregadas

## Limites atuais

Limite rígido configurado:

- até `2000` arquivos por pacote
- até `128 MB` de payload antes da compressão
- sessões locais expiram após `6` horas

Limite prático hoje:

- sem abrir SQLite: perto do limite de `128 MB`, dependendo do navegador e da RAM
- abrindo SQLite de verdade no navegador: o ideal é manter o banco individual em algo como `30 MB` a `60 MB`
- acima disso ainda pode funcionar, mas cresce muito o risco de pressão de memória, travamento da aba ou lentidão perceptível

Motivo:

- o arquivo existe no pacote e no `IndexedDB`
- ao abrir o banco, uma nova cópia vai para a memória WASM do `sql.js`
- consultas também podem materializar resultados adicionais em memória

## Seguranca e operacao

- o processamento pesado roda em `Web Worker`, reduzindo travamento da UI
- o preview abre em nova guia para evitar restrições de sandbox sobre `IndexedDB`
- os arquivos do pacote ficam em cache local temporário no `IndexedDB`
- o `Service Worker` só responde para a rota de preview

## Arquivos principais

- interface principal: [browser-wasm/index.html](/f:/workspace_coped/DASH-PACK/browser-wasm/index.html)
- configuração simples da chave: [browser-wasm/config.js](/f:/workspace_coped/DASH-PACK/browser-wasm/config.js)
- interface de empacotamento: [browser-wasm/pack.html](/f:/workspace_coped/DASH-PACK/browser-wasm/pack.html)
- interface de abertura: [browser-wasm/open.html](/f:/workspace_coped/DASH-PACK/browser-wasm/open.html)
- controlador do empacotamento: [browser-wasm/pack.js](/f:/workspace_coped/DASH-PACK/browser-wasm/pack.js)
- controlador da abertura: [browser-wasm/open.js](/f:/workspace_coped/DASH-PACK/browser-wasm/open.js)
- processamento pesado: [browser-wasm/crypto-worker.js](/f:/workspace_coped/DASH-PACK/browser-wasm/crypto-worker.js)
- formato e validações: [browser-wasm/lib/format.js](/f:/workspace_coped/DASH-PACK/browser-wasm/lib/format.js)
- service worker: [browser-wasm/sw.js](/f:/workspace_coped/DASH-PACK/browser-wasm/sw.js)
- modulo wasm: [browser-wasm/wasm/dashpack_core.wasm](/f:/workspace_coped/DASH-PACK/browser-wasm/wasm/dashpack_core.wasm)
