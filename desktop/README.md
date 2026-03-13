# DashPack Desktop

Shell Electron para reutilizar o frontend de `../browser-wasm` como aplicativo Windows.

## Desenvolvimento

```powershell
cd desktop
npm install
npm run start
```

## Gerar `.exe`

```powershell
cd desktop
npm install
npm run dist
```

Saida esperada:

- `desktop/dist/*.exe`

## Estrategia

- o Electron sobe um servidor HTTP local temporario
- a UI continua sendo `browser-wasm/index.html`
- isso preserva `Service Worker`, `IndexedDB`, `Web Worker` e o preview em nova janela
