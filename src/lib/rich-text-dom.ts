/**
 * rich-text-dom.ts - HTML to rich text blocks (rich-text.ts), in the
 * browser: what the report editor holds, and what is pasted into it from
 * Word, a web page or another app. Only the formatting a report keeps is
 * read (paragraphs, indents, lists, line breaks, bold, italic, underline);
 * fonts, sizes, colours, images, tables and links become plain text or go.
 *
 * Word does not paste real lists: each item is a paragraph whose style
 * says "mso-list: l0 level2 lfo1", with the bullet or number typed out in a
 * span marked "mso-list: Ignore". Those are read as list items.
 */
import { MAX_LEVEL, type RichBlock, type RichRun } from "./rich-text";

interface Format {
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

const SKIP = new Set([
  "SCRIPT",
  "STYLE",
  "META",
  "LINK",
  "TITLE",
  "HEAD",
  "TEMPLATE",
  "OBJECT",
  "IFRAME",
  "SVG",
  "IMG",
  "VIDEO",
  "AUDIO",
  "CANVAS",
  "INPUT",
  "BUTTON",
  "SELECT",
  "TEXTAREA",
]);
const BLOCK = new Set([
  "P",
  "DIV",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "PRE",
  "SECTION",
  "ARTICLE",
  "HEADER",
  "FOOTER",
  "ASIDE",
  "MAIN",
  "NAV",
  "FIGURE",
  "FIGCAPTION",
  "ADDRESS",
  "DL",
  "DT",
  "DD",
  "TABLE",
  "THEAD",
  "TBODY",
  "TFOOT",
  "TR",
  "CAPTION",
  "HR",
]);
/** A table cell ends with a space, so cells don't run into each other. */
const CELL = new Set(["TD", "TH"]);

const clampLevel = (n: number) => Math.max(0, Math.min(MAX_LEVEL, n));

/** A CSS length in pixels, or null. */
function cssPx(value: string): number | null {
  const m = /^\s*(-?[\d.]+)\s*(px|pt|in|cm|mm|em|rem)?\s*$/i.exec(value);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const unit = (m[2] ?? "px").toLowerCase();
  const k: Record<string, number> = {
    px: 1,
    pt: 96 / 72,
    in: 96,
    cm: 96 / 2.54,
    mm: 96 / 25.4,
    em: 16,
    rem: 16,
  };
  return n * k[unit];
}

/** The indent of a paragraph from its left margin or padding (40px a level). */
function indentOf(el: HTMLElement): number {
  const px =
    (cssPx(el.style.marginLeft) ?? 0) + (cssPx(el.style.paddingLeft) ?? 0);
  return px > 0 ? clampLevel(Math.round(px / 40)) : 0;
}

/** Word's list paragraph: its level (0-based) and whether it is numbered. */
function wordListItem(
  el: HTMLElement,
): { level: number; list: "bullet" | "number" } | null {
  const style = el.getAttribute("style") ?? "";
  const m = /mso-list:\s*l\d+\s+level(\d+)/i.exec(style);
  if (!m) return null;
  const marker = [...el.querySelectorAll<HTMLElement>("[style]")]
    .filter((s) => /mso-list:\s*ignore/i.test(s.getAttribute("style") ?? ""))
    .map((s) => s.textContent ?? "")
    .join("")
    .replace(/ /g, " ")
    .trim();
  const numbered = /^(\(?(\d+|[a-z]{1,2}|[ivxlc]+)[.)])/i.test(marker);
  return {
    level: clampLevel(parseInt(m[1], 10) - 1),
    list: numbered ? "number" : "bullet",
  };
}

function formatOf(el: HTMLElement, f: Format): Format {
  const next = { ...f };
  const tag = el.tagName;
  if (tag === "B" || tag === "STRONG") next.bold = true;
  if (tag === "I" || tag === "EM" || tag === "CITE") next.italic = true;
  if (tag === "U" || tag === "INS") next.underline = true;
  const s = el.style;
  if (s) {
    const w = s.fontWeight;
    if (w === "bold" || w === "bolder" || parseInt(w, 10) >= 600) {
      next.bold = true;
    } else if (w === "normal" || w === "lighter" || parseInt(w, 10) < 600) {
      next.bold = false; // Google Docs wraps everything in <b style="font-weight:normal">
    }
    if (s.fontStyle === "italic" || s.fontStyle === "oblique") {
      next.italic = true;
    } else if (s.fontStyle === "normal") next.italic = false;
    const deco = `${s.textDecoration} ${s.textDecorationLine}`;
    if (/underline/.test(deco)) next.underline = true;
    else if (/\bnone\b/.test(deco) && !/underline/.test(deco)) {
      next.underline = false;
    }
  }
  return next;
}

/** HTML (an element's children) to blocks. */
export function blocksFromDom(root: Node): RichBlock[] {
  const blocks: RichBlock[] = [];
  let cur: RichBlock | null = null;
  const lists: ("bullet" | "number")[] = [];
  let quote = 0;
  let paragraphIndent = 0;

  const end = () => {
    if (cur) {
      const runs = tidy(cur.runs);
      if (runs.length) blocks.push({ ...cur, runs });
    }
    cur = null;
  };
  const block = (): RichBlock => {
    cur ??= lists.length
      ? {
          // text after a nested list, still inside the item: a new item
          type: "item",
          list: lists.at(-1)!,
          level: clampLevel(lists.length - 1),
          runs: [],
        }
      : {
          type: "paragraph",
          indent: clampLevel(quote + paragraphIndent),
          runs: [],
        };
    return cur;
  };
  const text = (t: string, f: Format) => {
    if (!cur && !t.trim()) return; // spacing between blocks in the source
    const runs = block().runs;
    const last = runs.at(-1);
    if (
      last &&
      !!last.bold === f.bold &&
      !!last.italic === f.italic &&
      !!last.underline === f.underline
    ) {
      last.text += t;
    } else {
      const run: RichRun = { text: t };
      if (f.bold) run.bold = true;
      if (f.italic) run.italic = true;
      if (f.underline) run.underline = true;
      runs.push(run);
    }
  };

  const walk = (node: Node, f: Format, pre: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let t = (node.nodeValue ?? "").replace(/ /g, " ");
      t = pre ? t : t.replace(/[ \t\r\n\f]+/g, " ");
      if (pre) {
        t.split("\n").forEach((part, i) => {
          if (i > 0) text("\n", f);
          if (part) text(part, f);
        });
      } else if (t) text(t, f);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return; // comments etc.
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    if (/mso-list:\s*ignore/i.test(el.getAttribute("style") ?? "")) return;
    if (el.hidden || el.style?.display === "none") return;
    const fmt = formatOf(el, f);
    const kids = () => {
      for (const c of [...el.childNodes]) walk(c, fmt, pre || tag === "PRE");
    };

    if (tag === "BR") {
      // a <br> that only holds an empty line open adds nothing
      if (cur || el.nextSibling) text("\n", fmt);
      return;
    }
    if (tag === "UL" || tag === "OL" || tag === "MENU") {
      end();
      lists.push(tag === "OL" ? "number" : "bullet");
      kids();
      end();
      lists.pop();
      return;
    }
    if (tag === "LI") {
      end();
      const own = lists.length ? lists.at(-1)! : "bullet";
      cur = {
        type: "item",
        list: own,
        level: clampLevel(Math.max(0, lists.length - 1)),
        runs: [],
      };
      kids();
      end();
      return;
    }
    if (tag === "BLOCKQUOTE") {
      end();
      quote++;
      kids();
      end();
      quote--;
      return;
    }
    if (BLOCK.has(tag)) {
      end();
      const word = tag === "P" || tag === "DIV" ? wordListItem(el) : null;
      if (word) {
        cur = { type: "item", ...word, runs: [] };
        kids();
        end();
        return;
      }
      const before = paragraphIndent;
      if (!lists.length) paragraphIndent += indentOf(el);
      kids();
      end();
      paragraphIndent = before;
      return;
    }
    kids();
    if (CELL.has(tag) && cur) text(" ", fmt);
  };

  const none = { bold: false, italic: false, underline: false };
  for (const c of [...root.childNodes]) walk(c, none, false);
  end();
  return blocks;
}

/** Trim the spaces at the ends of a block and around its line breaks. */
function tidy(runs: RichRun[]): RichRun[] {
  const out = runs.map((r) => ({
    ...r,
    text: r.text.replace(/ *\n */g, "\n"),
  }));
  // no breaks at the very start or end
  while (out.length) {
    out[0].text = out[0].text.replace(/^[\s]+/, "");
    if (out[0].text) break;
    out.shift();
  }
  while (out.length) {
    const last = out[out.length - 1];
    last.text = last.text.replace(/[\s]+$/, "");
    if (last.text) break;
    out.pop();
  }
  return out.filter((r) => r.text);
}

/** Pasted or edited HTML (a string) to blocks. */
export function blocksFromHtml(html: string): RichBlock[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return blocksFromDom(doc.body);
}
