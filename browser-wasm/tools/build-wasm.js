import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import wabt from "wabt";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const inputPath = path.join(root, "wasm", "dashpack_core.wat");
const outputPath = path.join(root, "wasm", "dashpack_core.wasm");

const source = await fs.readFile(inputPath, "utf8");
const wabtModule = await wabt();
const parsed = wabtModule.parseWat(inputPath, source);
const { buffer } = parsed.toBinary({ log: false, write_debug_names: false });
await fs.writeFile(outputPath, Buffer.from(buffer));

console.log(`Generated ${outputPath}`);
