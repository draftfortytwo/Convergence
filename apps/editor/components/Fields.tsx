'use client';

import { CaretRight } from '@phosphor-icons/react';
import { Rich } from '@draft42/convergence-kit/react';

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

type Ctx = { siteUrl: string };

/**
 * Shows content read-only, laid out by its schema: every field with its label
 * and help, lists as collapsible items named by their item label. The editing
 * step reuses the same walk to show proposed changes.
 */
export default function Fields({ schema, value, siteUrl }: { schema: JsonSchema; value: unknown; siteUrl: string }) {
  const ctx = { siteUrl };
  if (kindOf(schema) === 'group' || schema.properties) {
    const entries = Object.entries(schema.properties ?? {});
    if (!entries.length) return <p className="muted" style={{ marginTop: 16 }}>This block has nothing to edit. It follows other content on the site.</p>;
    return <>{entries.map(([key, s]) => <Field key={key} name={key} schema={s} value={(value as Record<string, unknown>)?.[key]} ctx={ctx} />)}</>;
  }
  return <Field name="" schema={schema} value={value} ctx={ctx} />;
}

function Field({ name, schema, value, ctx }: { name: string; schema: JsonSchema; value: unknown; ctx: Ctx }) {
  const label = schema.title ?? humanise(name);
  const isList = kindOf(schema) === 'list';
  return (
    <div className="f">
      {label && (
        <div className="f-label">
          {label}
          {isList && Array.isArray(value) && <span className="f-count">{value.length}</span>}
          {schema.description && <span className="f-help">{schema.description}</span>}
        </div>
      )}
      <Value schema={schema} value={value} ctx={ctx} />
    </div>
  );
}

function Value({ schema, value, ctx }: { schema: JsonSchema; value: unknown; ctx: Ctx }): React.ReactNode {
  if (value === undefined || value === null) return <span className="f-empty">Not set</span>;
  const kind = kindOf(schema);

  switch (kind) {
    case 'richText':
      return <div className="f-value"><Rich text={String(value)} link={(href, c, k) => <span key={k} className="f-rich-link" title={href}>{c}</span>} /></div>;
    case 'date':
      return <div className="f-value">{formatDate(String(value))} <span className="mono muted">{String(value)}</span></div>;
    case 'url':
      return value === ''
        ? <span className="f-empty">Not set yet</span>
        : <a className="f-link mono" href={resolve(String(value), ctx)} target="_blank" rel="noreferrer">{String(value)}</a>;
    case 'image': {
      const img = value as { src: string; alt?: string; width?: number; height?: number };
      return (
        <div className="f-image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={resolve(img.src, ctx)} alt="" referrerPolicy="no-referrer" />
          <div>
            <div>{img.alt || <span className="f-empty">No description</span>}</div>
            <div className="mono muted">{img.width && img.height ? `${img.width}×${img.height} · ` : ''}{shortSrc(img.src)}</div>
          </div>
        </div>
      );
    }
    case 'select':
      return <span className="f-chip">{String(value)}</span>;
    case 'toggle':
      return <span className="f-chip">{value ? 'Yes' : 'No'}</span>;
    case 'list': {
      const items = Array.isArray(value) ? value : [];
      const item = schema.items ?? {};
      const labelKey = schema['x-item-label'];
      if (!items.length) return <span className="f-empty">Empty</span>;
      if (!isObject(item)) {
        return <ul className="f-list" style={{ paddingLeft: 18, margin: '4px 0 0' }}>{items.map((v, i) => <li key={i}><Value schema={item} value={v} ctx={ctx} /></li>)}</ul>;
      }
      return (
        <div className="f-list">
          {items.map((v, i) => {
            const title = labelKey && (v as Record<string, unknown>)?.[labelKey];
            return (
              <details className="f-item" key={i}>
                <summary><CaretRight size={12} weight="bold" />{typeof title === 'string' && title ? title : `${item.title ?? singular(schema.title) ?? 'Item'} ${i + 1}`}<span className="mono">{i + 1}</span></summary>
                <div className="f-item-body"><Fields schema={item} value={v} siteUrl={ctx.siteUrl} /></div>
              </details>
            );
          })}
        </div>
      );
    }
    case 'group':
      return <div className="f-group"><Fields schema={schema} value={value} siteUrl={ctx.siteUrl} /></div>;
    default:
      return <div className="f-value">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</div>;
  }
}

function kindOf(s: JsonSchema): string {
  if (s['x-kind']) return s['x-kind'];
  const inner = s.anyOf?.find(x => x['x-kind']);
  if (inner) return kindOf(inner);
  if (s.type === 'array') return 'list';
  if (s.type === 'object' || s.properties) return 'group';
  if (s.type === 'boolean') return 'toggle';
  if (s.enum) return 'select';
  return 'text';
}

const isObject = (s: JsonSchema) => kindOf(s) === 'group';
/** "Groups" → "Group", for naming untitled list items. */
const singular = (t?: string) => (t ? t.replace(/ies$/, 'y').replace(/s$/, '') : undefined);
const humanise = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const resolve = (src: string, { siteUrl }: Ctx) => (src.startsWith('/') ? siteUrl + src : src);
const shortSrc = (src: string) => (src.length > 48 ? src.slice(0, 22) + '…' + src.slice(-22) : src);

function formatDate(iso: string) {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
