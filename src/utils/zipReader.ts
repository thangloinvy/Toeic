/**
 * Trình đọc file ZIP thuần trình duyệt (không phụ thuộc thư viện ngoài):
 * Hỗ trợ chuẩn Store (method 0) và Deflate (method 8) qua Web DecompressionStream
 * (kèm fallback node:zlib khi chạy trong môi trường unit test Node/jiti).
 */

export interface ZipExtractedEntry {
  path: string;
  name: string;
  bytes: Uint8Array;
  isDirectory: boolean;
  getText: () => string;
  toBlob: (mimeType?: string) => Blob;
}

export interface SafeZipExtractResult {
  entries: ZipExtractedEntry[];
  corruptEntries: string[];
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([new Uint8Array(compressed)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const outBuf = await new Response(stream).arrayBuffer();
    return new Uint8Array(outBuf);
  }

  // Fallback an toàn cho Node.js / jiti unit tests
  const dynamicImport = new Function('m', 'return import(m)') as (
    m: string
  ) => Promise<{ inflateRawSync: (buf: Uint8Array) => Uint8Array }>;
  const zlib = await dynamicImport('node:zlib');
  const out = zlib.inflateRawSync(compressed);
  return new Uint8Array(out);
}

export async function extractZipEntriesSafe(
  buffer: ArrayBuffer
): Promise<SafeZipExtractResult> {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 22) {
    throw new Error(
      'File ZIP quá nhỏ hoặc bị hỏng (thiếu phần tiêu đề chuẩn của tệp ZIP).'
    );
  }

  const view = new DataView(buffer);

  // Tìm End of Central Directory (tối đa 65KB cuối file)
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (readUint32LE(view, i) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(
      'File ZIP bị hỏng hoặc không đúng định dạng ZIP chuẩn (thiếu EOCD). Hãy thử nén lại bằng ZIP chuẩn rồi tải lên.'
    );
  }

  const totalEntries = readUint16LE(view, eocdOffset + 10);
  const centralDirOffset = readUint32LE(view, eocdOffset + 16);

  if (totalEntries === 0xffff || centralDirOffset === 0xffffffff) {
    throw new Error(
      'File ZIP dùng định dạng ZIP64 (quá lớn). Hãy giải nén ra máy tính và chọn trực tiếp file .md + thư mục images/.'
    );
  }

  const decoder = new TextDecoder('utf-8');
  const entries: ZipExtractedEntry[] = [];
  const corruptEntries: string[] = [];

  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (
      cursor + 46 > bytes.length ||
      readUint32LE(view, cursor) !== CENTRAL_DIR_SIGNATURE
    ) {
      break;
    }

    const flags = readUint16LE(view, cursor + 8);
    const method = readUint16LE(view, cursor + 10);
    const compressedSize = readUint32LE(view, cursor + 20);
    const fileNameLen = readUint16LE(view, cursor + 28);
    const extraLen = readUint16LE(view, cursor + 30);
    const commentLen = readUint16LE(view, cursor + 32);
    const localHeaderOffset = readUint32LE(view, cursor + 42);

    const rawPath = decoder.decode(
      bytes.subarray(cursor + 46, cursor + 46 + fileNameLen)
    );
    cursor += 46 + fileNameLen + extraLen + commentLen;

    const cleanPath = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const isDirectory = cleanPath.endsWith('/');
    if (!cleanPath || cleanPath.startsWith('__MACOSX/') || isDirectory) {
      continue;
    }

    if ((flags & 0x1) !== 0) {
      throw new Error(
        `File ZIP đang được đặt mật khẩu bảo vệ ("${cleanPath}"). Hãy giải nén và nén lại không đặt mật khẩu rồi thử lại.`
      );
    }

    if (
      localHeaderOffset + 30 > bytes.length ||
      readUint32LE(view, localHeaderOffset) !== LOCAL_FILE_SIGNATURE
    ) {
      corruptEntries.push(cleanPath);
      continue;
    }

    const localNameLen = readUint16LE(view, localHeaderOffset + 26);
    const localExtraLen = readUint16LE(view, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compressedSize > bytes.length) {
      corruptEntries.push(cleanPath);
      continue;
    }
    const compressedSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let unpacked: Uint8Array;
    if (method === 0) {
      unpacked = new Uint8Array(compressedSlice);
    } else if (method === 8) {
      try {
        unpacked = await inflateRawBytes(compressedSlice);
      } catch {
        if (/\.(md|markdown|txt)$/i.test(cleanPath)) {
          throw new Error(
            `Không thể giải nén file Markdown "${cleanPath}" do dữ liệu ZIP bị lỗi.`
          );
        }
        corruptEntries.push(cleanPath);
        continue;
      }
    } else {
      throw new Error(
        `File "${cleanPath}" dùng chuẩn nén ZIP method=${method} chưa được hỗ trợ. Hãy nén lại dạng ZIP Deflate chuẩn hoặc chọn trực tiếp file .md + images/.`
      );
    }

    const baseName = cleanPath.split('/').pop() ?? cleanPath;
    entries.push({
      path: cleanPath,
      name: baseName,
      bytes: unpacked,
      isDirectory: false,
      getText: () => decoder.decode(unpacked),
      toBlob: (mimeType = 'application/octet-stream') =>
        new Blob([new Uint8Array(unpacked)], { type: mimeType }),
    });
  }

  return { entries, corruptEntries };
}

export async function extractZipEntries(
  buffer: ArrayBuffer
): Promise<ZipExtractedEntry[]> {
  const res = await extractZipEntriesSafe(buffer);
  return res.entries;
}
