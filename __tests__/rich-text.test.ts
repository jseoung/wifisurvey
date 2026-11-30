/**
 * Rich text for the report's summary, recommendations and notes
 * (rich-text.ts): the stored markup, reading it back, and its HTML.
 */
import { describe, expect, it } from "vitest";
import {
  parseInline,
  parseRichText,
  plainTextBlocks,
  richTextHtml,
  serializeRichText,
  type RichBlock,
} from "@/lib/rich-text";

const p = (text: string, indent = 0): RichBlock => ({
  type: "paragraph",
  indent,
  runs: [{ text }],
});
const li = (
  text: string,
  level = 0,
  list: "bullet" | "number" = "bullet",
): RichBlock => ({ type: "item", list, level, runs: [{ text }] });

describe("parseRichText", () => {
  it("reads text typed before 0.11.1 as it was shown", () => {
    expect(parseRichText("One.\n\nTwo\nlines.\n\n* a\n* b\n- c")).toEqual([
      p("One."),
      p("Two\nlines."),
      li("a"),
      li("b"),
      li("c"),
    ]);
    expect(parseRichText("")).toEqual([]);
    expect(parseRichText("\r\n\r\n")).toEqual([]);
  });

  it("reads nested and numbered lists, and indented paragraphs", () => {
    expect(
      parseRichText(
        "1. one\n  - sub\n    - subsub\n2) two\n\n> indented\n> > twice",
      ),
    ).toEqual([
      li("one", 0, "number"),
      li("sub", 1),
      li("subsub", 2),
      li("two", 0, "number"),
      { ...p("indented\ntwice", 1) },
    ]);
  });

  it("never nests more than one level below the item before", () => {
    expect(parseRichText("      - deep")).toEqual([li("deep", 0)]);
    expect(parseRichText("- a\n        - deep")).toEqual([
      li("a", 0),
      li("deep", 1),
    ]);
  });

  it("keeps line breaks inside a list item", () => {
    expect(parseRichText("- a\n  more\n- b")).toEqual([li("a\nmore"), li("b")]);
  });
});

describe("parseInline", () => {
  it("bold, italic and underline, also together", () => {
    expect(parseInline("a **b** *c* ++d++ ***e***")).toEqual([
      { text: "a " },
      { text: "b", bold: true },
      { text: " " },
      { text: "c", italic: true },
      { text: " " },
      { text: "d", underline: true },
      { text: " " },
      { text: "e", bold: true, italic: true },
    ]);
  });

  it("a lone marker is just text", () => {
    expect(parseInline("5 * 3 = 15")).toEqual([{ text: "5 * 3 = 15" }]);
    expect(parseInline("C++ and 2*2")).toEqual([{ text: "C++ and 2*2" }]);
    expect(parseInline("\\*not italic\\*")).toEqual([{ text: "*not italic*" }]);
  });
});

describe("serializeRichText", () => {
  const cases: RichBlock[][] = [
    [p("Plain."), p("Two\nlines.")],
    [
      {
        type: "paragraph",
        indent: 0,
        runs: [
          { text: "Mixed " },
          { text: "bold", bold: true },
          { text: ", " },
          {
            text: "all three\nover a break",
            bold: true,
            italic: true,
            underline: true,
          },
        ],
      },
    ],
    [li("a"), li("b", 1, "number"), li("c", 2), li("d"), p("after")],
    [
      p("indented", 2),
      p("- not a bullet"),
      p("1. not a number"),
      p("> not a quote"),
    ],
    [p("stars * and pluses + and \\ backslash, C++, **x**")],
    [li("item\nwith a break"), li("- dash", 1)],
  ];
  it.each(cases.map((c, i) => [i, c]))("round trip %i", (_, blocks) => {
    expect(parseRichText(serializeRichText(blocks as RichBlock[]))).toEqual(
      blocks,
    );
  });

  it("writes the markup a person could type", () => {
    expect(
      serializeRichText([
        p("Intro"),
        li("one", 0, "number"),
        li("sub", 1),
        li("two", 0, "number"),
      ]),
    ).toBe("Intro\n\n1. one\n  - sub\n1. two");
  });

  it("leaves out empty blocks", () => {
    expect(serializeRichText([p(""), li("  "), p("x")])).toBe("x");
  });
});

describe("richTextHtml", () => {
  it("nests lists and keeps numbering lists apart from bullets", () => {
    expect(
      richTextHtml([
        li("one", 0, "number"),
        li("sub", 1),
        li("two", 0, "number"),
        li("bullet"),
        p("end", 1),
      ]),
    ).toBe(
      '<ol><li>one<ul><li>sub</li></ul></li><li>two</li></ol><ul><li>bullet</li></ul><p style="margin-left:2em">end</p>',
    );
  });

  it("formats runs and escapes every character typed", () => {
    expect(
      richTextHtml([
        {
          type: "paragraph",
          indent: 0,
          runs: [
            { text: "<script>alert(1)</script>", bold: true },
            { text: "\n&\"'", italic: true, underline: true },
          ],
        },
      ]),
    ).toBe(
      "<p><strong>&lt;script&gt;alert(1)&lt;/script&gt;</strong><em><u><br>&amp;&quot;&#39;</u></em></p>",
    );
  });

  it("an item one level deeper with no parent still nests", () => {
    expect(richTextHtml([li("a", 1)])).toBe(
      "<ul><li><ul><li>a</li></ul></li></ul>",
    );
  });
});

describe("plainTextBlocks", () => {
  it("pasted plain text keeps its lines and no markup", () => {
    expect(plainTextBlocks("a *b*\r\nc\r\n\r\n- d")).toEqual([
      p("a *b*\nc"),
      p("- d"),
    ]);
  });
});
