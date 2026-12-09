import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'src/types/database.generated.ts');

const args = new Set(process.argv.slice(2));
const isCheckMode = args.has('--check');
const allowBootstrap = args.has('--allow-bootstrap');

function normalizeLineEndings(text) {
  return String(text || '').replace(/\r\n/g, '\n');
}

function readExistingOutput() {
  if (!fs.existsSync(OUTPUT_PATH)) return '';
  return normalizeLineEndings(fs.readFileSync(OUTPUT_PATH, 'utf8'));
}

function runSupabaseGenTypes() {
  const spawnArgs = ['gen', 'types', 'typescript', '--local', '--schema', 'public'];
  const spawnOptions = {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 16 * 1024 * 1024,
  };

  let res = spawnSync('supabase', spawnArgs, spawnOptions);
  if (res.error && res.error.code === 'ENOENT') {
    res = spawnSync('npx', ['--yes', 'supabase', ...spawnArgs], spawnOptions);
  }

  if (res.error) {
    return {
      ok: false,
      stdout: '',
      stderr: res.error.message,
      status: 1,
    };
  }

  return {
    ok: res.status === 0,
    stdout: normalizeLineEndings(res.stdout || ''),
    stderr: String(res.stderr || ''),
    status: res.status ?? 1,
  };
}

const existingContent = readExistingOutput();
const hasBootstrapMarker = existingContent.includes('BOOTSTRAP_PENDING_DOCKER_SYNC');

const gen = runSupabaseGenTypes();

if (!gen.ok) {
  const combined = `${gen.stderr}\n${gen.stdout}`;
  const isMissingContainerRuntime =
    /ContainerRuntimeNotFoundError|docker:\s*command not found|Cannot connect to the Docker daemon|local stack.*not running|connection refused/i.test(
      combined
    );

  if (isCheckMode && allowBootstrap && hasBootstrapMarker) {
    console.warn(
      '⚠ [db:types:check] Local Docker Supabase chưa chạy hoặc chưa cài Docker; giữ nguyên bootstrap types hiện tại (sẽ được xác thực bởi GitHub Actions CI).'
    );
    process.exit(0);
  }

  if (isMissingContainerRuntime) {
    console.error(
      [
        '✖ Không thể chạy `supabase gen types typescript --local`: Docker / Supabase local stack chưa sẵn sàng.',
        '  1. Cài & bật Docker Desktop (hoặc OrbStack / Podman).',
        '  2. Chạy `npm run db:start` (hoặc `npx supabase start`) để khởi tạo Postgres cục bộ từ `supabase/migrations/`.',
        '  3. Chạy lại `npm run db:types` để sinh `src/types/database.generated.ts`.',
        '',
        combined.trim(),
      ].join('\n')
    );
  } else {
    console.error(
      [
        `✖ \`supabase gen types typescript --local\` thất bại (exit code ${gen.status}).`,
        combined.trim(),
      ].join('\n')
    );
  }
  process.exit(1);
}

const generated = gen.stdout.trimStart();
if (!generated.includes('export type Database =') || !generated.includes('Functions:')) {
  console.error(
    '✖ Output từ `supabase gen types typescript --local` không hợp lệ (thiếu `export type Database =` hoặc `Functions:`).'
  );
  if (gen.stderr.trim()) {
    console.error(gen.stderr.trim());
  }
  process.exit(1);
}

const finalContent = generated.endsWith('\n') ? generated : `${generated}\n`;

if (isCheckMode) {
  if (existingContent === finalContent) {
    console.log('✔ `src/types/database.generated.ts` khớp 100% với local Supabase schema.');
    process.exit(0);
  }

  if (allowBootstrap && hasBootstrapMarker) {
    console.warn(
      '⚠ `src/types/database.generated.ts` đang mang dấu BOOTSTRAP_PENDING_DOCKER_SYNC; bỏ qua drift check trong chế độ --allow-bootstrap.'
    );
    process.exit(0);
  }

  console.error(
    [
      '✖ Schema drift phát hiện! `src/types/database.generated.ts` không khớp với migrations hiện tại.',
      '  Hãy chạy `npm run db:types` rồi commit lại `src/types/database.generated.ts`.',
    ].join('\n')
  );
  process.exit(1);
}

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, finalContent, 'utf8');
console.log(
  `✔ Đã cập nhật ${path.relative(ROOT_DIR, OUTPUT_PATH)} từ local Supabase (${finalContent.split('\n').length} dòng).`
);
