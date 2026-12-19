type JsonLdGraph = Record<string, unknown>;

// UTF-16 surrogates that have no partner half (e.g. an emoji cut in half by a
// .slice() at excerpt boundaries). JSON.stringify emits these as \uXXXX escapes,
// which Google reports as "Unparsable structured data: Truncated Unicode character".
const LONE_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function deepSanitizeStrings(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(LONE_SURROGATE_RE, '');
  if (Array.isArray(value)) return value.map(deepSanitizeStrings);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value)) out[k] = deepSanitizeStrings((value as Record<string, unknown>)[k]);
    return out;
  }
  return value;
}

/**
 * Serialize a JSON-LD graph into markup-safe JSON. Lone surrogates are stripped
 * before stringifying, and `<` is escaped so `</script>` (or `<!--`) in user
 * text cannot terminate the script element early.
 */
function serializeJsonLd(graph: JsonLdGraph): string {
  return JSON.stringify(deepSanitizeStrings(graph)).replace(/</g, '\\u003c');
}

export function JsonLd({ data }: { data: JsonLdGraph | JsonLdGraph[] }) {
  const graphs = Array.isArray(data) ? data : [data];
  return (
    <>
      {graphs.map((graph, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }}
        />
      ))}
    </>
  );
}
