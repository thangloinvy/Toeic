import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

/**
 * Optimizes embedded PNG/JPEG textures inside a GLB/VRM binary using macOS `sips`
 * while preserving 100% of glTF geometry, MToon materials, VRM metadata, SpringBones & blendShapes.
 * Usage: node scripts/optimize-vrm.mjs <input.vrm> <output.vrm> [maxDimension=512]
 */
function optimizeVrm(inputPath, outputPath, maxDim = 512) {
  const buf = fs.readFileSync(inputPath);
  const magic = buf.toString('ascii', 0, 4);
  const version = buf.readUInt32LE(4);
  if (magic !== 'glTF' || version !== 2) {
    throw new Error(`Invalid GLB/VRM header in ${inputPath}`);
  }

  let offset = 12;
  const jsonLen = buf.readUInt32LE(offset);
  const jsonType = buf.readUInt32LE(offset + 4);
  if (jsonType !== 0x4e4f534a) throw new Error('Expected JSON chunk first');
  const jsonText = buf.toString('utf8', offset + 8, offset + 8 + jsonLen);
  const gltf = JSON.parse(jsonText);

  offset += 8 + jsonLen;
  const binLen = buf.readUInt32LE(offset);
  const binType = buf.readUInt32LE(offset + 4);
  if (binType !== 0x004e4942) throw new Error('Expected BIN chunk second');
  const binBuf = buf.subarray(offset + 8, offset + 8 + binLen);

  // Track which bufferViews are images
  const imageBvMap = new Map();
  if (Array.isArray(gltf.images)) {
    for (let i = 0; i < gltf.images.length; i++) {
      const img = gltf.images[i];
      if (typeof img.bufferView === 'number') {
        imageBvMap.set(img.bufferView, img.mimeType || 'image/png');
      }
    }
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vrm-opt-'));
  const rebuiltChunks = [];
  let cursor = 0;

  try {
    const bufferViews = Array.isArray(gltf.bufferViews) ? gltf.bufferViews : [];
    for (let i = 0; i < bufferViews.length; i++) {
      const bv = bufferViews[i];
      const srcOffset = bv.byteOffset ?? 0;
      const srcLen = bv.byteLength;
      let chunk = Buffer.from(binBuf.subarray(srcOffset, srcOffset + srcLen));

      const mime = imageBvMap.get(i);
      if (mime && srcLen > 90 * 1024) {
        const isJpeg = /jpe?g/i.test(mime);
        const ext = isJpeg ? 'jpg' : 'png';
        const tmpFile = path.join(tmpDir, `tex-${i}.${ext}`);
        fs.writeFileSync(tmpFile, chunk);
        try {
          execFileSync('/usr/bin/sips', ['-Z', String(maxDim), tmpFile], {
            stdio: 'ignore',
          });
          const resized = fs.readFileSync(tmpFile);
          if (resized.length > 0 && resized.length < chunk.length) {
            chunk = resized;
          }
        } catch {
          // Keep original texture if sips skips it
        }
      }

      // Align every bufferView offset to 4 bytes
      const pad = (4 - (cursor % 4)) % 4;
      if (pad > 0) {
        rebuiltChunks.push(Buffer.alloc(pad, 0));
        cursor += pad;
      }

      bv.byteOffset = cursor;
      bv.byteLength = chunk.length;
      rebuiltChunks.push(chunk);
      cursor += chunk.length;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const binPad = (4 - (cursor % 4)) % 4;
  if (binPad > 0) {
    rebuiltChunks.push(Buffer.alloc(binPad, 0));
    cursor += binPad;
  }

  const finalBin = Buffer.concat(rebuiltChunks);
  if (Array.isArray(gltf.buffers) && gltf.buffers[0]) {
    gltf.buffers[0].byteLength = finalBin.length;
  }

  let newJsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (newJsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    newJsonBuf = Buffer.concat([newJsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const totalLength = 12 + 8 + newJsonBuf.length + 8 + finalBin.length;
  const outHeader = Buffer.alloc(12);
  outHeader.write('glTF', 0, 4, 'ascii');
  outHeader.writeUInt32LE(2, 4);
  outHeader.writeUInt32LE(totalLength, 8);

  const jsonChunkHdr = Buffer.alloc(8);
  jsonChunkHdr.writeUInt32LE(newJsonBuf.length, 0);
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4);

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(finalBin.length, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(
    outputPath,
    Buffer.concat([outHeader, jsonChunkHdr, newJsonBuf, binChunkHdr, finalBin])
  );

  const inMb = (buf.length / (1024 * 1024)).toFixed(2);
  const outMb = (totalLength / (1024 * 1024)).toFixed(2);
  console.log(`Optimized ${path.basename(inputPath)} -> ${path.basename(outputPath)}: ${inMb} MB -> ${outMb} MB`);
}

const [, , inArg, outArg, dimArg] = process.argv;
if (!inArg || !outArg) {
  console.error('Usage: node scripts/optimize-vrm.mjs <input.vrm> <output.vrm> [maxDimension]');
  process.exit(1);
}
optimizeVrm(inArg, outArg, dimArg ? Number(dimArg) : 512);
