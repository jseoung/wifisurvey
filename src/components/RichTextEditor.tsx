"use client";
/**
 * A small text editor for the report's summary, recommendations and notes:
 * bold, italic, underline, bulleted and numbered lists, indent and outdent.
 * It edits the browser's own editable HTML and stores what it holds as the
 * light markup in rich-text.ts, so only that formatting is kept. Pasting
 * from Word or a web page keeps the same formatting and drops the rest.
 *
 * Keys: Ctrl+B / I / U, Tab and Shift+Tab in a list to nest it or bring it
 * back, Enter for a new paragraph or item, Shift+Enter for a line break.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Underline,
} from "lucide-react";
import {
  parseRichText,
  plainTextBlocks,
  richTextHtml,
  richTextIsEmpty,
  serializeRichText,
  type RichBlock,
} from "@/lib/rich-text";
import { blocksFromDom, blocksFromHtml } from "@/lib/rich-text-dom";
import { cn } from "@/lib/utils";

type Command =
  | "bold"
  | "italic"
  | "underline"
  | "insertUnorderedList"
  | "insertOrderedList"
  | "indent"
  | "outdent";

const TOOLS: {
  command: Command;
  label: string;
  keys?: string;
  Icon: typeof Bold;
}[] = [
  { command: "bold", label: "Bold", keys: "Ctrl+B", Icon: Bold },
  { command: "italic", label: "Italic", keys: "Ctrl+I", Icon: Italic },
  { command: "underline", label: "Underline", keys: "Ctrl+U", Icon: Underline },
  { command: "insertUnorderedList", label: "Bulleted list", Icon: List },
  { command: "insertOrderedList", label: "Numbered list", Icon: ListOrdered },
  {
    command: "outdent",
    label: "Decrease indent",
    keys: "Shift+Tab",
    Icon: ListIndentDecrease,
  },
  {
    command: "indent",
    label: "Increase indent",
    keys: "Tab",
    Icon: ListIndentIncrease,
  },
];

/** What the editor shows for stored text; an empty paragraph to type in. */
function editorHtml(value: string): string {
  const html = richTextHtml(parseRichText(value));
  return html || "<p><br></p>";
}

/** Is the caret inside a list item of this editor? */
function caretInList(root: HTMLElement): boolean {
  const node = window.getSelection()?.anchorNode ?? null;
  const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentNode;
  const li = (el as Element | null)?.closest?.("li");
  return !!li && root.contains(li);
}

export function RichTextEditor({
  id,
  value,
  onChange,
  label,
  placeholder,
  maxLength,
  minRows = 4,
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  /** longest stored text; past it, changes are not saved */
  maxLength: number;
  minRows?: number;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // the stored text the editor's content came from or was last saved as
  const shown = useRef<string | null>(null);
  // nothing typed yet (an empty bullet counts as something)
  const [typedEmpty, setTypedEmpty] = useState(true);
  const empty = value === "" && typedEmpty;
  const [tooLong, setTooLong] = useState(false);

  // show the stored text, unless it is what was just typed here
  useEffect(() => {
    const el = ref.current;
    if (!el || value === shown.current) return;
    el.innerHTML = editorHtml(value);
    shown.current = value;
  }, [value]);

  const save = (blocks: RichBlock[]) => {
    const el = ref.current;
    setTypedEmpty(
      richTextIsEmpty(blocks) && !el?.querySelector("li, blockquote"),
    );
    const text = serializeRichText(blocks);
    if (text.length > maxLength) {
      setTooLong(true);
      return;
    }
    setTooLong(false);
    if (text === shown.current) return;
    shown.current = text;
    onChange(text);
  };

  const readEditor = () => {
    if (ref.current) save(blocksFromDom(ref.current));
  };

  const run = (command: Command) => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el) el.focus();
    // bold as <b>, not inline styles; Enter makes <p>
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand("defaultParagraphSeparator", false, "p");
    document.execCommand(command);
    readEditor();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Tab nests a list item; elsewhere it moves on to the next control
    if (e.key === "Tab" && ref.current && caretInList(ref.current)) {
      e.preventDefault();
      run(e.shiftKey ? "outdent" : "indent");
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const blocks = html
      ? blocksFromHtml(html)
      : plainTextBlocks(e.clipboardData.getData("text/plain"));
    if (!blocks.length) return;
    let insert = richTextHtml(blocks);
    // one plain paragraph goes into the line, not as a paragraph of its own
    const only = blocks[0];
    if (blocks.length === 1 && only.type === "paragraph" && !only.indent) {
      insert = insert.replace(/^<p>|<\/p>$/g, "");
    }
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand("insertHTML", false, insert);
    readEditor();
  };

  return (
    <div>
      <div
        className="flex flex-wrap gap-0.5 rounded-t-md border border-b-0 border-input bg-muted/40 p-1"
        role="toolbar"
        aria-label={`${label} formatting`}
        aria-controls={id}
      >
        {TOOLS.map(({ command, label: name, keys, Icon }) => (
          <button
            key={command}
            type="button"
            title={keys ? `${name} (${keys})` : name}
            aria-label={name}
            // keep the selection in the text while clicking
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(command)}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            data-testid={testId ? `${testId}-${command}` : undefined}
          >
            <Icon className="h-4 w-4" />
          </button>
        ))}
      </div>
      <div className="relative">
        <div
          ref={ref}
          id={id}
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          aria-invalid={tooLong || undefined}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          onInput={readEditor}
          onBlur={readEditor}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onDrop={(e) => e.preventDefault()}
          style={{ minHeight: `${minRows * 1.5 + 1}rem` }}
          className={cn(
            "rich-editor w-full rounded-b-md border border-input bg-background px-3 py-2 text-sm leading-6 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            tooLong && "border-destructive",
          )}
          data-testid={testId}
        />
        {empty && placeholder && (
          <div
            aria-hidden
            className="pointer-events-none absolute left-3 right-3 top-2 text-sm leading-6 text-muted-foreground"
          >
            {placeholder}
          </div>
        )}
      </div>
      {tooLong && (
        <p className="mt-1 text-xs text-destructive" role="alert">
          This is too long to save ({maxLength.toLocaleString()} characters at
          most). Shorten it to keep your changes.
        </p>
      )}
    </div>
  );
}
