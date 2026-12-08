/**
 * Repo-wide UI guardrails, checked on the source rather than per view.
 *
 * Hunt's desktop app also runs on touch tablets (LAN URL), so mouse-only habits
 * ship as real bugs there. Each rule below encodes a defect class found by the
 * 2026-11-22 UI audit; the message on failure names the fix.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { BTN_DANGER, BTN_GHOST, BTN_ICON, BTN_PRIMARY, BTN_SECONDARY, CHIP, FIELD } from "@/components/ui";

const ROOT = path.resolve(__dirname, "..", "..");
const COMPONENT_DIRS = ["src/components", "src/app"];
const MOBILE_HTML = "public/hunt-mobile.html";

/** Elements that render a <button>. */
const BUTTON_TAGS = new Set(["button", "motion.button", "ConfirmDeleteButton"]);

function sourceFiles(): string[] {
  return COMPONENT_DIRS.flatMap((dir) =>
    readdirSync(path.join(ROOT, dir))
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => path.join(dir, f).replace(/\\/g, "/"))
  );
}

interface ButtonClass {
  file: string;
  tag: string;
  line: number;
  /** Literal class text (template expressions dropped, identifiers kept as `{Name}`). */
  classes: string;
}

/** Collects literal class text from a className initializer, keeping identifier names. */
function classText(node: ts.Node | undefined): string {
  if (!node) return "";
  const parts: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n)) parts.push(n.text);
    else if (ts.isTemplateExpression(n)) {
      parts.push(n.head.text);
      n.templateSpans.forEach((s) => {
        visit(s.expression);
        parts.push(s.literal.text);
      });
    } else if (ts.isIdentifier(n)) parts.push(`{${n.text}}`);
    else ts.forEachChild(n, visit);
  };
  visit(node);
  return parts.join(" ");
}

function buttonClasses(): ButtonClass[] {
  const out: ButtonClass[] = [];
  for (const file of sourceFiles().filter((f) => f.endsWith(".tsx"))) {
    const text = readFileSync(path.join(ROOT, file), "utf8");
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node) => {
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const tag = n.tagName.getText(sf);
        if (BUTTON_TAGS.has(tag)) {
          const attr = n.attributes.properties.find(
            (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(sf) === "className"
          );
          if (attr?.initializer) {
            out.push({
              file,
              tag,
              line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1,
              classes: classText(attr.initializer),
            });
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

const has = (classes: string, re: RegExp) => re.test(` ${classes} `);
const where = (b: ButtonClass) => `${b.file}:${b.line}`;

describe("UI guardrails (source scan)", () => {
  const buttons = buttonClasses();

  it("finds the app's buttons (scanner sanity check)", () => {
    expect(buttons.length).toBeGreaterThan(100);
  });

  it("never sets text in the greys that fail AA on surfaces", () => {
    // neutral-500/600 and slate-500 measure 3.2-4.3:1 on surface and raised in both looks.
    const offenders = sourceFiles().flatMap((file) =>
      readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) =>
          /(?:^|[\s"'`:])text-(?:neutral-(?:500|600)|slate-500)\b/.test(line) ? [`${file}:${i + 1}`] : []
        )
    );
    expect(offenders, "use text-hud-muted (>= 5:1) for secondary text").toEqual([]);
  });

  it("never uses transition-all: name the animated properties", () => {
    const offenders = sourceFiles().flatMap((file) =>
      readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (/\btransition-all\b/.test(line) ? [`${file}:${i + 1}`] : []))
    );
    const mobile = readFileSync(path.join(ROOT, MOBILE_HTML), "utf8")
      .split("\n")
      .flatMap((line, i) => (/transition:\s*all\b/.test(line) ? [`${MOBILE_HTML}:${i + 1}`] : []));
    expect(
      [...offenders, ...mobile],
      "use transition-[color,background-color,border-color,opacity,transform] (or transition: <props>)"
    ).toEqual([]);
  });

  it("reveals hover-hidden buttons on touch and keyboard", () => {
    const offenders = buttons
      .filter((b) => has(b.classes, /\sopacity-0\s/))
      .filter(
        (b) =>
          !has(b.classes, /\shoverless:opacity-/) || !has(b.classes, /\sfocus-visible:opacity-100\s/)
      )
      .map(where);
    expect(
      offenders,
      "an opacity-0 button needs hoverless:opacity-* and focus-visible:opacity-100 (row deletes: ROW_DELETE_CLASS)"
    ).toEqual([]);
  });

  it("gives 16-20px buttons a hit area of at least 36px", () => {
    const offenders = buttons
      .filter((b) => has(b.classes, /\sh-[45]\s/) && has(b.classes, /\sw-[45]\s/))
      .filter((b) => !has(b.classes, /\sbefore:-inset-(2\.5|3|4)\s/))
      .map(where);
    expect(
      offenders,
      "add relative before:absolute before:-inset-3 (h-5) / before:-inset-2.5 (h-4) before:content-['']"
    ).toEqual([]);
  });

  it("gives every button a pressed state", () => {
    // Touch has no hover, so `active:` is the only feedback a tap gets. A class held in a
    // constant or prop (`{PRESSABLE}`, `{className}`) is checked where it is defined;
    // ConfirmDeleteButton adds its own in BASE_CLASS.
    const offenders = buttons
      .filter((b) => b.tag !== "ConfirmDeleteButton")
      .filter((b) => !has(b.classes, /\sactive:/) && !has(b.classes, /\{\w+\}/))
      .map(where);
    expect(offenders, "add active:opacity-80 (or active:scale-90 on a tick)").toEqual([]);
  });

  it("drops smooth scrolling under reduced motion", () => {
    // The global prefers-reduced-motion rule stops CSS scroll-behavior, not a scroll
    // started from script with behavior: "smooth".
    const scan = (file: string) =>
      readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) =>
          /behavior:\s*["']smooth["']/.test(line) && !/reduce/i.test(line) ? [`${file}:${i + 1}`] : []
        );
    const offenders = [...sourceFiles().flatMap(scan), ...scan(MOBILE_HTML)];
    expect(offenders, 'use behavior: prefersReducedMotion() ? "auto" : "smooth"').toEqual([]);
  });

  it("keeps text-xs chip buttons at least 32px tall", () => {
    // py-1.5 + text-xs (16px line) + border is ~30px: still under 32px without a min-height.
    const offenders = buttons
      .filter((b) => has(b.classes, /\spy-(0|0\.5|1|1\.5)\s/) && has(b.classes, /\stext-(xs|\[1[01]px\])\s/))
      .filter((b) => !has(b.classes, /\smin-h-/))
      .map(where);
    expect(offenders, "add min-h-8 coarse:min-h-11").toEqual([]);
  });

  it("never sets text below the 12px floor", () => {
    // The 2026-12-08 audit counted ~50 uses of 10-11px text: most of the UI was small, muted type.
    // text-xs (12px) is the floor for anything a person reads; an icon is sized with h-/w-.
    const tooSmall = (line: string) => {
      const px = /text-\[(\d+(?:\.\d+)?)px\]/.exec(line);
      const rem = /text-\[(\d*\.?\d+)rem\]/.exec(line);
      return (px !== null && Number(px[1]) < 12) || (rem !== null && Number(rem[1]) < 0.75);
    };
    const offenders = sourceFiles().flatMap((file) =>
      readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (tooSmall(line) ? [`${file}:${i + 1}`] : []))
    );
    expect(offenders, "use text-xs (12px) or larger").toEqual([]);
  });

  it("the shared control styles (components/ui.tsx) carry the touch and pressed rules themselves", () => {
    // A view that uses one of these gets the rules for free; a `{BTN_PRIMARY}` class is
    // "checked where it is defined", and this is where.
    for (const [name, classes] of Object.entries({ BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BTN_DANGER })) {
      expect(has(classes, /\smin-h-8\s/), `${name}: 32px on fine pointers`).toBe(true);
      expect(has(classes, /\scoarse:min-h-11\s/), `${name}: 44px on coarse pointers`).toBe(true);
      expect(has(classes, /\sactive:/), `${name}: a pressed state`).toBe(true);
      expect(has(classes, /\sdisabled:opacity-40\s/), `${name}: a disabled state`).toBe(true);
      expect(has(classes, /\stransition-all\s/), `${name}: names its animated properties`).toBe(false);
    }
    expect(has(BTN_ICON, /\sh-8\s/) && has(BTN_ICON, /\scoarse:h-11\s/) && has(BTN_ICON, /\sactive:/)).toBe(true);
    expect(has(CHIP, /\smin-h-8\s/) && has(CHIP, /\scoarse:min-h-11\s/) && has(CHIP, /\sactive:/)).toBe(true);
    // A field shows focus with its border, and drops the global outline with a class that
    // outranks it (`focus:`; a bare `outline-none` loses to the global :focus-visible rule).
    expect(has(FIELD, /\sfocus:outline-none\s/) && has(FIELD, /\sfocus:border-accent\/60\s/)).toBe(true);
    expect(has(FIELD, /\scoarse:min-h-11\s/)).toBe(true);
  });

  it("never relies on a bare outline-none to hide a field's focus ring", () => {
    // globals.css draws `:focus-visible { outline }` with the specificity of one class and later
    // in the sheet, so `outline-none` alone loses and a square ring shows inside a rounded field
    // (the command palette, 2026-12-08). Use focus:outline-none or focus-visible:outline-none
    // and show focus another way (a border, a ring).
    const offenders = sourceFiles()
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((file) =>
        readFileSync(path.join(ROOT, file), "utf8")
          .split("\n")
          .flatMap((line, i) =>
            /<(input|textarea|select)/.test(line) || /^\s*className=/.test(line)
              ? /(?:^|[\s"'`])outline-none/.test(line) && /(bg-transparent|placeholder:)/.test(line)
                ? [`${file}:${i + 1}`]
                : []
              : []
          )
      );
    expect(offenders, "use focus:outline-none or focus-visible:outline-none on a field").toEqual([]);
  });
});
