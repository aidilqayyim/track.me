// Points a downloaded offline style's relative paths at the local folder.
// No imports, so Node's test runner can load it.

const isAbsolute = (u: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(u);

type Style = {
  glyphs?: unknown;
  sprite?: unknown;
  sources?: Record<string, { url?: unknown } & Record<string, unknown>>;
} & Record<string, unknown>;

/** baseFileUrl must end with "/", e.g. "file:///.../maps/upm/". Returns a new object. */
export function rewriteStyleUrls(style: object, baseFileUrl: string): object {
  const s = style as Style;
  const out: Style = { ...s };
  if (typeof s.glyphs === "string" && !isAbsolute(s.glyphs)) out.glyphs = baseFileUrl + s.glyphs;
  if (typeof s.sprite === "string" && !isAbsolute(s.sprite)) out.sprite = baseFileUrl + s.sprite;
  if (s.sources) {
    out.sources = {};
    for (const [id, src] of Object.entries(s.sources)) {
      const url = src.url;
      if (typeof url === "string" && url.startsWith("pmtiles://") && !isAbsolute(url.slice(10))) {
        out.sources[id] = { ...src, url: "pmtiles://" + baseFileUrl + url.slice(10) };
      } else {
        out.sources[id] = src;
      }
    }
  }
  return out;
}
