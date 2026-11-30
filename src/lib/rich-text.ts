/**
 * rich-text.ts - the formatting a report's summary, recommendations and
 * notes can have: paragraphs (optionally indented), bulleted and numbered
 * lists nested up to MAX_LEVEL deep, line breaks, and bold, italic and
 * underline. Nothing else: no fonts, sizes or colours.
 *
 * It is stored as plain text with light markup, so the survey file keeps a
 * string and text typed before 0.11.1 reads as it did:
 *
 *   A paragraph. **bold**, *italic*, ++underline++
 *   a line break inside it
 *
 *   > an indented paragraph (one "> " per level)
 *
 *   - a bullet
 *     - a nested bullet (two spaces per level)
 *   1. a numbered item (the numbers are worked out, not stored)
 *
 * A blank line ends a paragraph; list items follow each other line by line.
 * A backslash keeps the next character as typed ("\*" is a star).
 */

export interface RichRun {
  /** may hold "\n" for a line break */
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export type RichBlock =
  | { type: "paragraph"; indent: number; runs: RichRun[] }
  | {
      type: "item";
      list: "bullet" | "number";
      level: number;
      runs: RichRun[];
    };

/** The deepest list level and paragraph indent (0 is not indented). */
export const MAX_LEVEL = 5;

const clampLevel = (n: number) =>
  Math.max(0, Math.min(MAX_LEVEL, Math.floor(n)));

/* ---------- reading the stored text ---------- */

const ITEM_LINE = /^( *)([-*•]|\d{1,3}[.)])[ \t]+(.*)$/;
const QUOTE_LINE = /^((?:> ?)+)(.*)$/;

type Style = "bold" | "italic" | "underline";
const MARKERS: [string, Style][] = [
  ["**", "bold"],
  ["++", "underline"],
  ["*", "italic"],
];

/**
 * Inline markup to runs. A marker only formats when it is closed later in
 * the same block; a lone "*" stays a star.
 */
export function parseInline(text: string): RichRun[] {
  type Tok = { text: string } | { marker: Style; raw: string };
  const toks: Tok[] = [];
  let buf = "";
  for (let i = 0; i < text.length;) {
    if (text[i] === "\\" && i + 1 < text.length) {
      buf += text[i + 1];
      i += 2;
      continue;
    }
    const m = MARKERS.find(([raw]) => text.startsWith(raw, i));
    if (m) {
      if (buf) toks.push({ text: buf });
      buf = "";
      toks.push({ marker: m[1], raw: m[0] });
      i += m[0].length;
      continue;
    }
    buf += text[i];
    i++;
  }
  if (buf) toks.push({ text: buf });

  // pair the markers of each style in order; an unpaired last one is text
  const paired = new Set<number>();
  for (const [, style] of MARKERS) {
    const at = toks.flatMap((t, i) =>
      "marker" in t && t.marker === style ? [i] : [],
    );
    for (let k = 0; k + 1 < at.length; k += 2) {
      paired.add(at[k]);
      paired.add(at[k + 1]);
    }
  }

  const runs: RichRun[] = [];
  const on = { bold: false, italic: false, underline: false };
  for (const [i, t] of toks.entries()) {
    if ("marker" in t) {
      if (paired.has(i)) {
        on[t.marker] = !on[t.marker];
        continue;
      }
      pushRun(runs, { text: t.raw, ...on });
      continue;
    }
    pushRun(runs, { text: t.text, ...on });
  }
  return runs;
}

/** Add a run, merging it into the last one when they look the same. */
function pushRun(runs: RichRun[], run: RichRun) {
  if (!run.text) return;
  const last = runs.at(-1);
  // a bare line break has no look of its own: it joins the run before it
  if (last && /^\n+$/.test(run.text)) {
    last.text += run.text;
    return;
  }
  const clean: RichRun = { text: run.text };
  if (run.bold) clean.bold = true;
  if (run.italic) clean.italic = true;
  if (run.underline) clean.underline = true;
  if (
    last &&
    !!last.bold === !!clean.bold &&
    !!last.italic === !!clean.italic &&
    !!last.underline === !!clean.underline
  ) {
    last.text += clean.text;
  } else {
    runs.push(clean);
  }
}

/** The stored text as blocks. Plain text from before 0.11.1 works too. */
export function parseRichText(text: string): RichBlock[] {
  type Raw =
    | { type: "paragraph"; indent: number; lines: string[] }
    | {
        type: "item";
        list: "bullet" | "number";
        level: number;
        lines: string[];
      };
  const raws: Raw[] = [];
  let open: Raw | null = null;
  let lastLevel = -1; // list level of the item before, for clamping jumps

  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.replace(/\s+$/, "");
    if (!line.trim()) {
      open = null;
      lastLevel = -1;
      continue;
    }
    const item = ITEM_LINE.exec(line);
    if (item) {
      // a level can only go one deeper than the item before it
      const level = clampLevel(
        Math.min(Math.floor(item[1].length / 2), lastLevel + 1),
      );
      lastLevel = level;
      open = {
        type: "item",
        list: /\d/.test(item[2]) ? "number" : "bullet",
        level,
        lines: [item[3]],
      };
      raws.push(open);
      continue;
    }
    if (open) {
      // a line break inside the block; its leading indent is layout only
      open.lines.push(line.replace(/^\s*(?:> ?)*/, ""));
      continue;
    }
    const trimmed = line.replace(/^\s+/, "");
    const quote = QUOTE_LINE.exec(trimmed);
    const indent = quote ? (quote[1].match(/>/g) ?? []).length : 0;
    open = {
      type: "paragraph",
      indent: clampLevel(indent),
      lines: [quote ? quote[2] : trimmed],
    };
    lastLevel = -1;
    raws.push(open);
  }

  return raws.flatMap((r): RichBlock[] => {
    const runs = parseInline(r.lines.join("\n"));
    if (r.type === "paragraph") {
      return runs.length ? [{ type: "paragraph", indent: r.indent, runs }] : [];
    }
    return [{ type: "item", list: r.list, level: r.level, runs }];
  });
}

/* ---------- writing it back ---------- */

/** Escape what would read as markup. */
function escapeInline(text: string): string {
  return text.replace(/[\\*+]/g, (c) => `\\${c}`);
}

/** Escape what would read as a list item or indent at the start of a line. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(\s*)([-•]|\d{1,3}[.)])(?=[ \t]|$)/, "$1\\$2")
    .replace(/^(\s*)>/, "$1\\>");
}

function serializeRuns(runs: RichRun[]): string {
  let out = "";
  for (const r of runs) {
    let t = escapeInline(r.text);
    // markers go around each line, so a break never sits inside one
    const wrap = (s: string, m: string) =>
      s
        .split("\n")
        .map((l) => (l ? `${m}${l}${m}` : l))
        .join("\n");
    if (r.underline) t = wrap(t, "++");
    if (r.italic) t = wrap(t, "*");
    if (r.bold) t = wrap(t, "**");
    out += t;
  }
  return out;
}

/** Blocks as stored text (parseRichText reads it back the same). */
export function serializeRichText(blocks: readonly RichBlock[]): string {
  let out = "";
  let prev: RichBlock | null = null;
  for (const b of blocks) {
    const text = serializeRuns(b.runs);
    if (!text.trim()) continue;
    const lines = text.split("\n");
    let s: string;
    if (b.type === "item") {
      const pad = "  ".repeat(b.level);
      const marker = b.list === "number" ? "1." : "-";
      s = [
        `${pad}${marker} ${lines[0]}`,
        ...lines.slice(1).map((l) => `${pad}  ${escapeLineStart(l)}`),
      ].join("\n");
    } else {
      const quote = "> ".repeat(b.indent);
      s = lines.map((l) => `${quote}${escapeLineStart(l)}`).join("\n");
    }
    if (prev) out += prev.type === "item" && b.type === "item" ? "\n" : "\n\n";
    out += s;
    prev = b;
  }
  return out;
}

/** Plain text (pasted from outside): lines as they are, no markup. */
export function plainTextBlocks(text: string): RichBlock[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/^\n+|\s+$/g, ""))
    .filter((p) => p.trim())
    .map((p) => ({ type: "paragraph", indent: 0, runs: [{ text: p }] }));
}

/** The words only, for checking whether there is anything to show. */
export const richTextIsEmpty = (blocks: readonly RichBlock[]) =>
  blocks.every((b) => b.runs.every((r) => !r.text.trim()));

/* ---------- HTML ---------- */

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

function runsHtml(runs: readonly RichRun[]): string {
  return runs
    .map((r) => {
      let h = escapeHtml(r.text).replace(/\n/g, "<br>");
      if (r.underline) h = `<u>${h}</u>`;
      if (r.italic) h = `<em>${h}</em>`;
      if (r.bold) h = `<strong>${h}</strong>`;
      return h;
    })
    .join("");
}

/**
 * Blocks as HTML: <p>, nested <ul>/<ol>, <strong>, <em>, <u>, <br>.
 * Every bit of text is escaped. The editor and the report both use it.
 */
export function richTextHtml(
  blocks: readonly RichBlock[],
  opts: { emptyParagraph?: string } = {},
): string {
  let out = "";
  // the lists open at each level, and whether an <li> is open in them
  const stack: { tag: "ul" | "ol"; liOpen: boolean }[] = [];
  const closeTo = (depth: number) => {
    while (stack.length > depth) {
      const top = stack.pop()!;
      if (top.liOpen) out += "</li>";
      out += `</${top.tag}>`;
    }
  };
  for (const b of blocks) {
    if (b.type === "paragraph") {
      closeTo(0);
      const style = b.indent ? ` style="margin-left:${b.indent * 2}em"` : "";
      const inner = runsHtml(b.runs) || (opts.emptyParagraph ?? "");
      out += `<p${style}>${inner}</p>`;
      continue;
    }
    const tag = b.list === "number" ? "ol" : "ul";
    const depth = b.level + 1;
    closeTo(depth);
    // a list of another kind at the same level starts a new list
    if (stack.length === depth && stack[depth - 1].tag !== tag) {
      closeTo(depth - 1);
    }
    while (stack.length < depth) {
      const parent = stack.at(-1);
      if (parent && !parent.liOpen) {
        out += "<li>";
        parent.liOpen = true;
      }
      out += `<${tag}>`;
      stack.push({ tag, liOpen: false });
    }
    const top = stack[depth - 1];
    if (top.liOpen) out += "</li>";
    out += `<li>${runsHtml(b.runs)}`;
    top.liOpen = true;
  }
  closeTo(0);
  return out;
}
