import {
  HEADER_SIZE,
  MAGIC,
  MAX_FILES,
  MAX_TOTAL_BYTES,
  VERSION,
} from "./config.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function normalizeInputPath(path) {
  return path.replace(/\\/g, "/").replace(/^\/+/, "");
}

export function commonLeadingSegment(paths) {
  const first = paths[0]?.split("/")[0] ?? "";
  if (!first) {
    return "";
  }

  return paths.every((path) => path === first || path.startsWith(`${first}/`)) ? `${first}/` : "";
}

export function stripPrefix(path, prefix) {
  return prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
}

export function sanitizeRelativePath(path) {
  const normalized = normalizeInputPath(path).split("/").filter(Boolean);
  if (!normalized.length) {
    throw new Error("Caminho vazio no pacote.");
  }

  for (const part of normalized) {
    if (part === "." || part === "..") {
      throw new Error(`Caminho invalido no pacote: ${path}`);
    }

    if (/[\u0000-\u001f]/.test(part)) {
      throw new Error(`Caminho contem caracteres de controle: ${path}`);
    }
  }

  return normalized.join("/");
}

export function validatePackageShape(files) {
  if (files.length === 0) {
    throw new Error("Nenhum arquivo selecionado.");
  }

  if (files.length > MAX_FILES) {
    throw new Error(`Pacote excede o limite de ${MAX_FILES} arquivos.`);
  }

  let totalBytes = 0;
  const paths = new Set();
  for (const file of files) {
    file.path = sanitizeRelativePath(file.path);
    totalBytes += file.bytes.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error(`Pacote excede o limite de ${Math.round(MAX_TOTAL_BYTES / 1024 / 1024)} MB.`);
    }

    if (paths.has(file.path)) {
      throw new Error(`Caminho duplicado no pacote: ${file.path}`);
    }
    paths.add(file.path);
  }

  if (!paths.has("index.html")) {
    throw new Error("O pacote precisa conter index.html na raiz logica.");
  }
}

export function buildManifest({ packageName, files }) {
  const totalBytes = files.reduce((sum, file) => sum + file.bytes.byteLength, 0);
  return {
    schemaVersion: 1,
    packageVersion: VERSION,
    packageName,
    entrypoint: "index.html",
    fileCount: files.length,
    totalBytes,
    createdAt: new Date().toISOString(),
  };
}

export function injectInternalManifest(files, manifest) {
  const manifestBytes = encoder.encode(JSON.stringify(manifest, null, 2));
  const filtered = files.filter((file) => file.path !== "__dashpack/manifest.json");
  filtered.push({
    path: "__dashpack/manifest.json",
    bytes: manifestBytes,
  });
  filtered.sort((left, right) => left.path.localeCompare(right.path));
  return filtered;
}

export function serializeFiles(files) {
  const descriptorSizes = files.reduce((total, file) => total + 4 + encoder.encode(file.path).length + 8 + 8, 4);
  const dataSize = files.reduce((total, file) => total + file.bytes.byteLength, 0);
  const output = new Uint8Array(descriptorSizes + dataSize);
  const view = new DataView(output.buffer);

  let cursor = 0;
  view.setUint32(cursor, files.length, true);
  cursor += 4;

  let currentOffset = 0n;
  for (const file of files) {
    const pathBytes = encoder.encode(file.path);
    view.setUint32(cursor, pathBytes.length, true);
    cursor += 4;
    output.set(pathBytes, cursor);
    cursor += pathBytes.length;
    view.setBigUint64(cursor, currentOffset, true);
    cursor += 8;
    view.setBigUint64(cursor, BigInt(file.bytes.byteLength), true);
    cursor += 8;
    currentOffset += BigInt(file.bytes.byteLength);
  }

  for (const file of files) {
    output.set(file.bytes, cursor);
    cursor += file.bytes.byteLength;
  }

  return output;
}

export function parseSerializedFiles(payload, manifestOffset) {
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  let cursor = 0;
  const fileCount = view.getUint32(cursor, true);
  cursor += 4;

  const descriptors = [];
  for (let index = 0; index < fileCount; index += 1) {
    const pathLength = view.getUint32(cursor, true);
    cursor += 4;
    const path = decoder.decode(payload.slice(cursor, cursor + pathLength));
    cursor += pathLength;
    const offset = Number(view.getBigUint64(cursor, true));
    cursor += 8;
    const size = Number(view.getBigUint64(cursor, true));
    cursor += 8;
    descriptors.push({ path, offset, size });
  }

  const files = [];
  for (const descriptor of descriptors) {
    const start = manifestOffset + descriptor.offset;
    const end = start + descriptor.size;
    if (start < manifestOffset || end > payload.byteLength) {
      throw new Error(`Arquivo fora dos limites do payload: ${descriptor.path}`);
    }

    files.push({
      path: sanitizeRelativePath(descriptor.path),
      bytes: payload.slice(start, end),
    });
  }

  validatePackageShape(files);
  return files;
}

export function buildHeader({ fileCount, plainSize, compressedSize, salt, nonce, authTag, compressedHash }) {
  const output = new Uint8Array(HEADER_SIZE);
  const view = new DataView(output.buffer);
  output.set(encoder.encode(MAGIC), 0);
  view.setUint16(8, VERSION, true);
  view.setUint16(10, 1, true);
  view.setUint32(12, fileCount, true);
  view.setBigUint64(16, BigInt(plainSize), true);
  view.setBigUint64(24, BigInt(compressedSize), true);
  output.set(salt, 32);
  output.set(nonce, 48);
  output.set(authTag, 60);
  output.set(compressedHash, 76);
  return output;
}

export function parseHeader(packageBytes) {
  const view = new DataView(packageBytes.buffer, packageBytes.byteOffset, packageBytes.byteLength);
  return {
    magic: decoder.decode(packageBytes.slice(0, 8)),
    version: view.getUint16(8, true),
    fileCount: view.getUint32(12, true),
    plainSize: Number(view.getBigUint64(16, true)),
    compressedSize: Number(view.getBigUint64(24, true)),
    salt: packageBytes.slice(32, 48),
    nonce: packageBytes.slice(48, 60),
    authTag: packageBytes.slice(60, 76),
    compressedHash: packageBytes.slice(76, 108),
  };
}

export function guessPackageName(files) {
  const path = files[0]?.webkitRelativePath || files[0]?.name || "dashboard";
  return sanitizeRelativePath(normalizeInputPath(path).split("/")[0] || "dashboard");
}

export function contentTypeFor(path) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "html": return "text/html; charset=utf-8";
    case "css": return "text/css; charset=utf-8";
    case "js": return "text/javascript; charset=utf-8";
    case "json": return "application/json; charset=utf-8";
    case "svg": return "image/svg+xml";
    case "png": return "image/png";
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "gif": return "image/gif";
    case "woff": return "font/woff";
    case "woff2": return "font/woff2";
    default: return "application/octet-stream";
  }
}

export function equalBytes(left, right) {
  if (left.byteLength !== right.byteLength) {
    return false;
  }

  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }

  return true;
}

export function concatUint8Arrays(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return output;
}
