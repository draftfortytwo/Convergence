/**
 * JSON Patch (RFC 6902: add, remove, replace, move) applied to a copy.
 *
 * One extension for page files: a path segment after `blocks` may be a block
 * id instead of an index, so `/blocks/advisors/props/heading` works and stays
 * right even after blocks are added or moved earlier in the same patch.
 */

export type PatchOp =
  | { op: 'add'; path: string; value: unknown }
  | { op: 'replace'; path: string; value: unknown }
  | { op: 'remove'; path: string }
  | { op: 'move'; from: string; path: string };

export class PatchError extends Error {}

type Container = Record<string, unknown> | unknown[];

export function applyPatch<T>(doc: T, ops: PatchOp[]): T {
  if (!Array.isArray(ops) || ops.length === 0) throw new PatchError('No operations given');
  if (ops.length > 200) throw new PatchError('Too many operations in one edit (max 200)');
  let out = structuredClone(doc) as unknown;
  ops.forEach((op, i) => {
    try {
      out = applyOne(out, op);
    } catch (e) {
      throw new PatchError(`Operation ${i + 1} (${op?.op} ${(op as { path?: string })?.path ?? ''}): ${(e as Error).message}`);
    }
  });
  return out as T;
}

function applyOne(doc: unknown, op: PatchOp): unknown {
  switch (op?.op) {
    case 'add': return put(doc, parse(op.path, doc), clone(op.value), 'add');
    case 'replace': return put(doc, parse(op.path, doc), clone(op.value), 'replace');
    case 'remove': return take(doc, parse(op.path, doc)).doc;
    case 'move': {
      const from = parse(op.from, doc);
      const { doc: without, value } = take(doc, from);
      return put(without, parse(op.path, without), value, 'add');
    }
    default: throw new Error(`Unknown op "${(op as { op?: string })?.op}". Use add, remove, replace or move.`);
  }
}

const clone = (v: unknown) => (v === undefined ? (() => { throw new Error('Missing value'); })() : structuredClone(v));

/** Splits a JSON Pointer, resolving block ids under /blocks to indexes. */
function parse(pointer: string, doc: unknown): string[] {
  if (typeof pointer !== 'string' || (pointer !== '' && !pointer.startsWith('/'))) throw new Error(`Bad path "${pointer}"`);
  const parts = pointer === '' ? [] : pointer.slice(1).split('/').map(p => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (parts[0] === 'blocks' && parts.length > 1 && !/^\d+$/.test(parts[1]) && parts[1] !== '-') {
    const blocks = (doc as { blocks?: { id: string }[] })?.blocks;
    const i = Array.isArray(blocks) ? blocks.findIndex(b => b?.id === parts[1]) : -1;
    if (i < 0) throw new Error(`No block with id "${parts[1]}"`);
    parts[1] = String(i);
  }
  for (const p of parts) if (p === '__proto__' || p === 'constructor' || p === 'prototype') throw new Error('Bad path');
  return parts;
}

function walk(doc: unknown, parts: string[]): Container {
  let cur = doc;
  for (const p of parts) {
    if (Array.isArray(cur)) {
      const i = index(p, cur.length, false);
      cur = cur[i];
    } else if (cur && typeof cur === 'object' && Object.hasOwn(cur, p)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      throw new Error(`Nothing at "${p}"`);
    }
  }
  if (!cur || typeof cur !== 'object') throw new Error('Path goes through a value that isn’t a list or group');
  return cur as Container;
}

function index(p: string, length: number, forInsert: boolean): number {
  if (p === '-' && forInsert) return length;
  if (!/^\d+$/.test(p)) throw new Error(`"${p}" isn’t a list position`);
  const i = Number(p);
  if (i > length || (!forInsert && i === length)) throw new Error(`Position ${i} is past the end of the list (${length} items)`);
  return i;
}

function put(doc: unknown, parts: string[], value: unknown, mode: 'add' | 'replace'): unknown {
  if (parts.length === 0) return value;
  const parent = walk(doc, parts.slice(0, -1));
  const key = parts[parts.length - 1];
  if (Array.isArray(parent)) {
    if (mode === 'add') parent.splice(index(key, parent.length, true), 0, value);
    else parent[index(key, parent.length, false)] = value;
  } else {
    if (mode === 'replace' && !Object.hasOwn(parent, key)) throw new Error(`No field "${key}" to replace (use add)`);
    parent[key] = value;
  }
  return doc;
}

function take(doc: unknown, parts: string[]): { doc: unknown; value: unknown } {
  if (parts.length === 0) throw new Error('Can’t remove the whole document');
  const parent = walk(doc, parts.slice(0, -1));
  const key = parts[parts.length - 1];
  if (Array.isArray(parent)) {
    const i = index(key, parent.length, false);
    return { doc, value: parent.splice(i, 1)[0] };
  }
  if (!Object.hasOwn(parent, key)) throw new Error(`No field "${key}" to remove`);
  const value = parent[key];
  delete parent[key];
  return { doc, value };
}
