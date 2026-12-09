import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'supabase/migrations');
const OUTPUT_PATH = path.join(ROOT_DIR, 'src/types/database.generated.ts');

function stripSqlCommentsOutsideStrings(sql) {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let dollarTag = null;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        out += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }

    if (inSingle) {
      out += ch;
      if (ch === "'" && next === "'") {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '$') {
      const m = sql.slice(i).match(/^\$([A-Za-z0-9_]*)\$/);
      if (m) {
        dollarTag = m[0];
        out += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  return out;
}

function splitTopLevelCommas(input) {
  const parts = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 1;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findMatchingParen(str, openIdx) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = openIdx; i < str.length; i += 1) {
    const ch = str[i];
    const next = str[i + 1];
    if (inSingle) {
      if (ch === "'" && next === "'") {
        i += 1;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function sqlTypeToTs(rawType, tableSet) {
  const cleaned = rawType
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const isArray = cleaned.endsWith('[]') || /\barray$/.test(cleaned);
  const base = cleaned
    .replace(/\[\]$/, '')
    .replace(/\s+array$/, '')
    .replace(/^public\./, '')
    .trim();

  if (base === 'trigger') return '__TRIGGER__';
  if (base === 'void') return 'undefined';

  let ts = 'unknown';
  if (
    [
      'uuid',
      'text',
      'varchar',
      'character varying',
      'char',
      'character',
      'date',
      'time',
      'timetz',
      'timestamp',
      'timestamptz',
      'timestamp with time zone',
      'timestamp without time zone',
      'interval',
      'citext',
    ].includes(base)
  ) {
    ts = 'string';
  } else if (
    [
      'int',
      'int2',
      'int4',
      'int8',
      'integer',
      'smallint',
      'bigint',
      'numeric',
      'decimal',
      'real',
      'float4',
      'float8',
      'double precision',
      'serial',
      'bigserial',
    ].includes(base)
  ) {
    ts = 'number';
  } else if (['bool', 'boolean'].includes(base)) {
    ts = 'boolean';
  } else if (['json', 'jsonb'].includes(base)) {
    ts = 'Json';
  } else if (tableSet && tableSet.has(base)) {
    ts = `Database["public"]["Tables"]["${base}"]["Row"]`;
  } else if (base === 'record') {
    ts = 'Record<string, unknown>';
  }

  return isArray ? `${ts}[]` : ts;
}

function parseSqlReturnType(rawReturn, tableSet) {
  const cleaned = rawReturn
    .replace(/\s+/g, ' ')
    .trim();
  const lower = cleaned.toLowerCase();

  if (lower.startsWith('setof ')) {
    const inner = cleaned.slice(6).trim();
    const innerTs = sqlTypeToTs(inner, tableSet);
    return `${innerTs}[]`;
  }
  if (lower.startsWith('table(') || lower.startsWith('table (')) {
    const openIdx = cleaned.indexOf('(');
    const closeIdx = findMatchingParen(cleaned, openIdx);
    const inner = closeIdx > openIdx ? cleaned.slice(openIdx + 1, closeIdx) : '';
    const cols = splitTopLevelCommas(inner).map((colDef) => {
      const tokens = colDef.trim().split(/\s+/);
      const colName = tokens[0].replace(/^"|"$/g, '');
      const colType = tokens.slice(1).join(' ');
      return `${colName}: ${sqlTypeToTs(colType, tableSet)}`;
    });
    return `{ ${cols.join('; ')} }[]`;
  }
  return sqlTypeToTs(cleaned, tableSet);
}

function parseFunctionParams(rawArgs) {
  const parts = splitTopLevelCommas(rawArgs);
  const parsed = [];

  for (const part of parts) {
    let text = part.trim();
    if (!text) continue;

    let hasDefault = false;
    const defaultMatch = text.match(/^(.*?)\s+(?:default\s+.+|=\s*.+)$/i);
    if (defaultMatch) {
      // Check `DEFAULT` / `=` outside parens/quotes
      const defaultIdx = text.search(/\s+(?:default\s+|=\s*)/i);
      if (defaultIdx > 0) {
        hasDefault = true;
        text = text.slice(0, defaultIdx).trim();
      }
    }

    // Strip parameter mode (IN, OUT, INOUT, VARIADIC)
    text = text.replace(/^(?:in|out|inout|variadic)\s+/i, '').trim();
    const tokens = text.split(/\s+/);
    if (tokens.length < 2) continue;

    const paramName = tokens[0].replace(/^"|"$/g, '');
    const paramTypeRaw = tokens.slice(1).join(' ');
    parsed.push({
      name: paramName,
      tsType: sqlTypeToTs(paramTypeRaw, null),
      optional: hasDefault,
    });
  }

  return parsed;
}

const migrationFiles = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith('.sql'))
  .sort((a, b) => a.localeCompare(b));

const tables = new Map(); // tableName -> Map<colName, { tsType, nullable }>
const functions = new Map(); // funcName -> { params, returnRaw }

for (const fileName of migrationFiles) {
  const rawSql = fs.readFileSync(path.join(MIGRATIONS_DIR, fileName), 'utf8');
  const sql = stripSqlCommentsOutsideStrings(rawSql);

  // 1. CREATE TABLE [IF NOT EXISTS] public.<name> (...)
  const createTableRe =
    /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z0-9_]+)\s*\(/gi;
  let tm;
  while ((tm = createTableRe.exec(sql))) {
    const tableName = tm[1].toLowerCase();
    const openIdx = tm.index + tm[0].length - 1;
    const closeIdx = findMatchingParen(sql, openIdx);
    if (closeIdx === -1) continue;
    const body = sql.slice(openIdx + 1, closeIdx);
    if (!tables.has(tableName)) tables.set(tableName, new Map());
    const colMap = tables.get(tableName);
    for (const def of splitTopLevelCommas(body)) {
      const trimmed = def.trim();
      if (/^(constraint|primary\s+key|unique|check|foreign\s+key|exclude)\b/i.test(trimmed)) {
        continue;
      }
      const m = trimmed.match(/^"?([a-z0-9_]+)"?\s+(.+)$/i);
      if (!m) continue;
      const colName = m[1].toLowerCase();
      const rest = m[2];
      // Extract type up to first constraint keyword
      const typeChunk = rest
        .split(
          /\s+(?:not\s+null|null|default|primary\s+key|references|unique|check|generated|collate)\b/i
        )[0]
        .trim();
      const notNull = /\bnot\s+null\b|\bprimary\s+key\b/i.test(rest);
      colMap.set(colName, {
        tsType: sqlTypeToTs(typeChunk, null),
        nullable: !notNull,
      });
    }
  }

  // 2. ALTER TABLE [IF EXISTS] public.<name> ADD [COLUMN] [IF NOT EXISTS] ...
  const alterTableRe =
    /\balter\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z0-9_]+)\s+([\s\S]*?);/gi;
  let am;
  while ((am = alterTableRe.exec(sql))) {
    const tableName = am[1].toLowerCase();
    const alterBody = am[2];
    const addColRe =
      /\badd\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(?!(?:constraint|primary|unique|check|foreign)\b)"?([a-z0-9_]+)"?\s+([^\n,;]+)/gi;
    let cm;
    while ((cm = addColRe.exec(alterBody))) {
      const colName = cm[1].toLowerCase();
      const rest = cm[2].trim();
      if (!tables.has(tableName)) tables.set(tableName, new Map());
      const typeChunk = rest
        .split(
          /\s+(?:not\s+null|null|default|primary\s+key|references|unique|check|generated|collate)\b/i
        )[0]
        .trim();
      const notNull = /\bnot\s+null\b/i.test(rest);
      tables.get(tableName).set(colName, {
        tsType: sqlTypeToTs(typeChunk, null),
        nullable: !notNull,
      });
    }
  }

  // 3. Track DROP FUNCTION before or outside CREATE in migration 025
  if (fileName.startsWith('025_')) {
    const dropExplicitRe = /\bdrop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?([a-z0-9_]+)\s*\(/gi;
    let dm;
    while ((dm = dropExplicitRe.exec(sql))) {
      functions.delete(dm[1].toLowerCase());
    }
  }

  // 4. CREATE [OR REPLACE] FUNCTION public.<name>(...) RETURNS <ret>
  const createFnRe =
    /\bcreate\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi;
  let fm;
  while ((fm = createFnRe.exec(sql))) {
    const fnName = fm[1].toLowerCase();
    const openIdx = fm.index + fm[0].length - 1;
    const closeIdx = findMatchingParen(sql, openIdx);
    if (closeIdx === -1) continue;
    const rawArgs = sql.slice(openIdx + 1, closeIdx);
    const afterParen = sql.slice(closeIdx + 1);
    const retMatch = afterParen.match(
      /^\s*returns\s+([\s\S]*?)\s+(?:language|immutable|stable|volatile|security|set\b|as\b)/i
    );
    if (!retMatch) continue;
    const returnRaw = retMatch[1].trim();
    if (/^trigger$/i.test(returnRaw)) {
      functions.delete(fnName);
      continue;
    }

    functions.set(fnName, {
      params: parseFunctionParams(rawArgs),
      returnRaw,
    });
  }
}

const tableNames = new Set(tables.keys());
const sortedTableNames = [...tableNames].sort((a, b) => a.localeCompare(b));
const sortedFnNames = [...functions.keys()].sort((a, b) => a.localeCompare(b));

const lines = [];
lines.push('// BOOTSTRAP_PENDING_DOCKER_SYNC');
lines.push('// Generated deterministically from supabase/migrations/000..032.');
lines.push('// Replace cleanly by running: npm run db:types (with local Docker Supabase running)');
lines.push('// or by dispatching `.github/workflows/ci-verify.yml` (`commit_synced_types: true`).');
lines.push('');
lines.push('export type Json =');
lines.push('  | string');
lines.push('  | number');
lines.push('  | boolean');
lines.push('  | null');
lines.push('  | { [key: string]: Json | undefined }');
lines.push('  | Json[];');
lines.push('');
lines.push('export type Database = {');
lines.push('  public: {');
lines.push('    Tables: {');

for (const tableName of sortedTableNames) {
  const cols = [...tables.get(tableName).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  lines.push(`      ${tableName}: {`);
  lines.push('        Row: {');
  for (const [colName, col] of cols) {
    lines.push(`          ${colName}: ${col.tsType}${col.nullable ? ' | null' : ''};`);
  }
  lines.push('        };');
  lines.push('        Insert: {');
  for (const [colName, col] of cols) {
    lines.push(`          ${colName}?: ${col.tsType} | null;`);
  }
  lines.push('        };');
  lines.push('        Update: {');
  for (const [colName, col] of cols) {
    lines.push(`          ${colName}?: ${col.tsType} | null;`);
  }
  lines.push('        };');
  lines.push('        Relationships: [];');
  lines.push('      };');
}

lines.push('    };');
lines.push('    Views: {');
lines.push('      [_ in never]: never;');
lines.push('    };');
lines.push('    Functions: {');

for (const fnName of sortedFnNames) {
  const fn = functions.get(fnName);
  const retTs = parseSqlReturnType(fn.returnRaw, tableNames);
  lines.push(`      ${fnName}: {`);
  if (fn.params.length === 0) {
    lines.push('        Args: Record<PropertyKey, never>;');
  } else {
    lines.push('        Args: {');
    for (const p of fn.params) {
      lines.push(`          ${p.name}${p.optional ? '?' : ''}: ${p.tsType};`);
    }
    lines.push('        };');
  }
  lines.push(`        Returns: ${retTs};`);
  lines.push('      };');
}

lines.push('    };');
lines.push('    Enums: {');
lines.push('      [_ in never]: never;');
lines.push('    };');
lines.push('    CompositeTypes: {');
lines.push('      [_ in never]: never;');
lines.push('    };');
lines.push('  };');
lines.push('};');
lines.push('');

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, lines.join('\n'), 'utf8');
console.log(
  `✔ Bootstrapped ${path.relative(ROOT_DIR, OUTPUT_PATH)} from ${migrationFiles.length} migration files (${sortedTableNames.length} tables, ${sortedFnNames.length} functions).`
);
