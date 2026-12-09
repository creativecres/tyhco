import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const DIST_APPS_DIR = path.resolve("dist", "apps");
const APPS = ["yiguirro", "hormiga", "tucan"];
const STRIP_CUSTOM_SECTIONS = new Set(["name", "producers"]);

function readU32Leb(buf, offset) {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < buf.length) {
    const byte = buf[pos++];
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result >>> 0, nextOffset: pos };
    }
    shift += 7;
  }
  throw new Error(`Unexpected EOF reading LEB128 at offset ${offset}`);
}

function stripWasmDebugSections(buf) {
  if (
    buf.length < 8 ||
    buf[0] !== 0x00 ||
    buf[1] !== 0x61 ||
    buf[2] !== 0x73 ||
    buf[3] !== 0x6d
  ) {
    throw new Error("Invalid WASM magic header");
  }

  const keptChunks = [buf.subarray(0, 8)];
  let offset = 8;

  while (offset < buf.length) {
    const sectionStart = offset;
    const sectionId = buf[offset++];
    const sizeInfo = readU32Leb(buf, offset);
    const payloadStart = sizeInfo.nextOffset;
    const sectionEnd = payloadStart + sizeInfo.value;

    let shouldStrip = false;
    if (sectionId === 0) {
      const nameLen = readU32Leb(buf, payloadStart);
      const nameStart = nameLen.nextOffset;
      const sectionName = buf
        .subarray(nameStart, nameStart + nameLen.value)
        .toString("utf8");
      if (STRIP_CUSTOM_SECTIONS.has(sectionName)) {
        shouldStrip = true;
      }
    }

    if (!shouldStrip) {
      keptChunks.push(buf.subarray(sectionStart, sectionEnd));
    }

    offset = sectionEnd;
  }

  return Buffer.concat(keptChunks);
}

function fmtMb(bytes) {
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

for (const app of APPS) {
  const wasmPath = path.join(DIST_APPS_DIR, app, "app_bg.wasm");
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`Missing built WASM file: ${wasmPath}`);
  }

  const rawBuf = fs.readFileSync(wasmPath);
  const strippedBuf = stripWasmDebugSections(rawBuf);
  const gzBuf = zlib.gzipSync(strippedBuf, { level: 9 });
  const brBuf = zlib.brotliCompressSync(strippedBuf, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 10,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: strippedBuf.length,
    },
  });

  const outPath = path.join(DIST_APPS_DIR, app, "app_bg.wasm.gzbin");
  fs.writeFileSync(outPath, gzBuf);
  fs.writeFileSync(
    path.join(DIST_APPS_DIR, app, "app_bg.wasm.br"),
    brBuf,
  );
  fs.unlinkSync(wasmPath);

  console.log(
    `[prepare-web-wasm] ${app}: ${fmtMb(rawBuf.length)} -> stripped ${fmtMb(strippedBuf.length)} -> gzbin ${fmtMb(gzBuf.length)} -> br ${fmtMb(brBuf.length)}`,
  );
}
