import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject, ValidateFunction } from 'ajv';
import type { SiteManifest } from '@draft42/convergence-kit';

/** The slice of JSON Schema the kit produces, plus its x- editor hints. */
export type JsonSchema = {
  type?: string | string[];
  title?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  enum?: unknown[];
  format?: string;
  'x-kind'?: string;
  'x-item-label'?: string;
};

const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export function kindOf(s: JsonSchema | undefined): string {
  if (!s) return 'text';
  if (s['x-kind']) return s['x-kind'];
  const inner = s.anyOf?.find(x => x['x-kind']);
  if (inner) return kindOf(inner);
  if (s.type === 'array') return 'list';
  if (s.type === 'object' || s.properties) return 'group';
  if (s.type === 'boolean') return 'toggle';
  if (s.enum) return 'select';
  return 'text';
}

/**
 * Validates content against a site's manifest. Each block is checked against
 * its own type's schema (clearer errors than the page-wide union), plus the
 * rules JSON Schema can't express: unique block ids and non-reusable blocks.
 */
export class Validator {
  private ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  private blocks = new Map<string, ValidateFunction>();
  private globals = new Map<string, ValidateFunction>();

  constructor(private manifest: SiteManifest) {
    for (const [type, b] of Object.entries(manifest.blocks)) this.blocks.set(type, this.ajv.compile(closed(b.props)));
    for (const [name, g] of Object.entries(manifest.globals)) this.globals.set(name, this.ajv.compile(closed(g.schema)));
  }

  /** Problems with a page file; empty when valid. `basePage` is the published version, for the reusable rule. */
  page(page: unknown, basePage?: unknown): string[] {
    const problems: string[] = [];
    if (!page || typeof page !== 'object' || Array.isArray(page)) return ['A page must be an object with title and blocks'];
    const p = page as Record<string, unknown>;
    for (const k of Object.keys(p)) if (!['title', 'description', 'blocks'].includes(k)) problems.push(`${k}: pages only have title, description and blocks`);
    if (typeof p.title !== 'string' || !p.title.trim()) problems.push('title: required');
    if (p.description !== undefined && (typeof p.description !== 'string' || !p.description.trim())) problems.push('description: must be text, or left out');
    if (!Array.isArray(p.blocks)) return [...problems, 'blocks: must be a list'];

    const before = new Set(((basePage as { blocks?: { type: string }[] })?.blocks ?? []).map(b => b.type));
    const ids = new Set<string>();
    p.blocks.forEach((raw, i) => {
      const at = `blocks[${i}]`;
      const b = raw as Record<string, unknown>;
      if (!b || typeof b !== 'object') { problems.push(`${at}: must be an object with id, type and props`); return; }
      for (const k of Object.keys(b)) if (!['id', 'type', 'props'].includes(k)) problems.push(`${at}.${k}: blocks only have id, type and props`);
      if (typeof b.id !== 'string' || !ID.test(b.id)) problems.push(`${at}.id: must be kebab-case, e.g. "speakers"`);
      else if (ids.has(b.id)) problems.push(`${at}.id: "${b.id}" is used twice on this page`);
      else ids.add(b.id);
      const def = this.manifest.blocks[String(b.type)];
      if (!def) { problems.push(`${at}.type: "${String(b.type)}" isn’t one of this site’s blocks (${Object.keys(this.manifest.blocks).join(', ')})`); return; }
      if (!def.reusable && !before.has(String(b.type))) problems.push(`${at}.type: "${b.type}" can’t be added to pages`);
      problems.push(...this.run(this.blocks.get(String(b.type))!, b.props, `${at}.props`));
    });
    return problems;
  }

  global(name: string, value: unknown): string[] {
    const v = this.globals.get(name);
    if (!v) return [`Unknown site-wide content "${name}"`];
    return this.run(v, value, name);
  }

  blockProps(type: string, props: unknown): string[] {
    const v = this.blocks.get(type);
    return v ? this.run(v, props, 'props') : [`Unknown block type "${type}"`];
  }

  private run(v: ValidateFunction, value: unknown, prefix: string): string[] {
    if (v(value)) return [];
    return dedupe((v.errors ?? []).map(e => `${prefix}${pointerToPath(e.instancePath)}: ${message(e)}`));
  }
}

/**
 * A copy of a schema where every object rejects fields it doesn't declare.
 * (The kit exports input schemas, which allow extra fields because Zod strips
 * them; the editor refuses them instead, so nothing is silently dropped.)
 */
function closed(schema: unknown): object {
  const s = structuredClone(schema) as Record<string, unknown>;
  (function visit(n: unknown) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(visit); return; }
    const o = n as Record<string, unknown>;
    if (o.properties && o.additionalProperties === undefined) o.additionalProperties = false;
    Object.values(o).forEach(visit);
  })(s);
  return s;
}

function pointerToPath(ptr: string) {
  return ptr.split('/').slice(1).map(p => (/^\d+$/.test(p) ? `[${p}]` : `.${p}`)).join('');
}

function message(e: ErrorObject): string {
  switch (e.keyword) {
    case 'required': return `missing required field "${(e.params as { missingProperty: string }).missingProperty}"`;
    case 'additionalProperties': return `unknown field "${(e.params as { additionalProperty: string }).additionalProperty}"`;
    case 'minLength': return (e.params as { limit: number }).limit === 1 ? 'can’t be empty' : `must be at least ${(e.params as { limit: number }).limit} characters`;
    case 'maxLength': return `must be at most ${(e.params as { limit: number }).limit} characters`;
    case 'enum': return `must be one of ${(e.params as { allowedValues: unknown[] }).allowedValues.map(v => JSON.stringify(v)).join(', ')}`;
    case 'minItems': return `needs at least ${(e.params as { limit: number }).limit} item(s)`;
    case 'maxItems': return `can have at most ${(e.params as { limit: number }).limit} items`;
    case 'pattern': return 'isn’t in the right format';
    default: return e.message ?? 'is invalid';
  }
}

const dedupe = (xs: string[]) => [...new Set(xs)];
