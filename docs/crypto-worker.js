import {
  buildHeader,
  buildManifest,
  commonLeadingSegment,
  concatUint8Arrays,
  guessPackageName,
  injectInternalManifest,
  normalizeInputPath,
  parseHeader,
  parseSerializedFiles,
  serializeFiles,
  stripPrefix,
  validatePackageShape,
  equalBytes,
} from "./lib/format.js";
import { HEADER_SIZE } from "./lib/config.js";

const encoder = new TextEncoder();
let wasm;

self.addEventListener("message", async (event) => {
  const { id, type, payload } = event.data;

  try {
    await ensureWasm();

    if (type === "pack") {
      const result = await packPackage(payload);
      self.postMessage({ id, ok: true, result }, transferList(result));
      return;
    }

    if (type === "open") {
      const result = await openPackage(payload);
      self.postMessage({ id, ok: true, result }, transferList(result));
      return;
    }

    throw new Error(`Operacao desconhecida: ${type}`);
  } catch (error) {
    self.postMessage({ id, ok: false, error: error.message });
  }
});

async function packPackage({ files, password }) {
  report("Validando arquivos...");
  if (!password) {
    throw new Error("Informe a senha do pacote.");
  }

  const normalized = files.map((file) => ({
    path: normalizeInputPath(file.path),
    bytes: new Uint8Array(file.bytes),
  }));

  const prefix = commonLeadingSegment(normalized.map((entry) => entry.path));
  const packageFiles = normalized.map((entry) => ({
    path: stripPrefix(entry.path, prefix),
    bytes: entry.bytes,
  }));

  validatePackageShape(packageFiles);

  const packageName = guessPackageName(files);
  const manifest = buildManifest({ packageName, files: packageFiles });
  const finalFiles = injectInternalManifest(packageFiles, manifest);
  validatePackageShape(finalFiles);

  report("Serializando pacote...");
  const serialized = serializeFiles(finalFiles);

  report("Comprimindo payload...");
  const compressed = await gzipBytes(serialized);
  const compressedHash = await sha256(compressed);

  report("Criptografando pacote...");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const { ciphertext, authTag } = await encryptAesGcm(compressed, key, nonce);
  const header = buildHeader({
    fileCount: finalFiles.length,
    plainSize: serialized.byteLength,
    compressedSize: ciphertext.byteLength,
    salt,
    nonce,
    authTag,
    compressedHash,
  });

  const packageBytes = concatUint8Arrays([header, ciphertext]);
  report("Pacote pronto.");

  return {
    packageName,
    packageBytes,
    stats: {
      fileCount: finalFiles.length,
      plainSize: serialized.byteLength,
      compressedSize: compressed.byteLength,
      outputSize: packageBytes.byteLength,
    },
  };
}

async function openPackage({ packageBytes, password }) {
  report("Validando cabecalho...");
  if (!password) {
    throw new Error("Informe a senha do pacote.");
  }

  const bytes = new Uint8Array(packageBytes);
  validateHeaderWithWasm(bytes);
  const header = parseHeader(bytes);

  report("Descriptografando pacote...");
  const ciphertext = bytes.slice(HEADER_SIZE);
  if (ciphertext.byteLength !== header.compressedSize) {
    throw new Error("Tamanho do payload criptografado diverge do cabecalho.");
  }

  const key = await deriveAesKey(password, header.salt);
  const compressed = await decryptAesGcm(ciphertext, key, header.nonce, header.authTag);

  report("Verificando integridade...");
  const actualHash = await sha256(compressed);
  if (!equalBytes(actualHash, header.compressedHash)) {
    throw new Error("Falha na verificacao SHA-256.");
  }

  report("Descomprimindo payload...");
  const serialized = await gunzipBytes(compressed);
  if (serialized.byteLength !== header.plainSize) {
    throw new Error("Tamanho descomprimido divergente.");
  }

  report("Lendo manifesto binario...");
  const manifestOffset = wasm.exports.manifest_data_offset(writeWasm(serialized), serialized.byteLength);
  if (manifestOffset < 0) {
    throw new Error("Manifesto binario invalido.");
  }

  const files = parseSerializedFiles(serialized, manifestOffset);
  const manifestFile = files.find((file) => file.path === "__dashpack/manifest.json");
  const manifest = manifestFile ? JSON.parse(new TextDecoder().decode(manifestFile.bytes)) : null;

  report("Pacote aberto.");
  return {
    header,
    files,
    manifest,
  };
}

function transferList(result) {
  const transfer = [];
  if (result.packageBytes) {
    transfer.push(result.packageBytes.buffer);
  }
  if (result.files) {
    for (const file of result.files) {
      transfer.push(file.bytes.buffer);
    }
  }
  return transfer;
}

function report(message) {
  self.postMessage({ type: "progress", message });
}

async function ensureWasm() {
  if (wasm) {
    return;
  }

  const response = await fetch("./wasm/dashpack_core.wasm");
  if (!response.ok) {
    throw new Error("Nao foi possivel carregar o modulo WASM.");
  }

  try {
    ({ instance: wasm } = await WebAssembly.instantiateStreaming(response.clone(), {}));
  } catch {
    const bytes = await response.arrayBuffer();
    ({ instance: wasm } = await WebAssembly.instantiate(bytes, {}));
  }
}

function writeWasm(bytes) {
  const memory = wasm.exports.memory;
  const required = bytes.byteLength;
  const available = memory.buffer.byteLength;
  if (required > available) {
    memory.grow(Math.ceil((required - available) / 65536));
  }

  const output = new Uint8Array(memory.buffer, 0, bytes.byteLength);
  output.set(bytes);
  return 0;
}

function validateHeaderWithWasm(packageBytes) {
  const result = wasm.exports.validate_header(writeWasm(packageBytes), packageBytes.byteLength);
  if (result === 0) {
    return;
  }
  if (result === 1) throw new Error("Arquivo menor que o cabecalho esperado.");
  if (result === 2) throw new Error("Magic invalido para o pacote web.");
  if (result === 3) throw new Error("Versao do pacote nao suportada.");
  throw new Error("Cabecalho invalido.");
}

async function gzipBytes(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipBytes(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function deriveAesKey(password, salt) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 150000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptAesGcm(bytes, key, nonce) {
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, key, bytes));
  return {
    ciphertext: encrypted.slice(0, encrypted.byteLength - 16),
    authTag: encrypted.slice(encrypted.byteLength - 16),
  };
}

async function decryptAesGcm(ciphertext, key, nonce, authTag) {
  const payload = concatUint8Arrays([ciphertext, authTag]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, key, payload));
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}
