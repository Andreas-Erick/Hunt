// Phone page type: every face ships with the app (no request to a font host, so the page looks the
// same offline), the web copy and the APK copy hold the same files, and no text is set under 12px.
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..");
const WEB_FONTS = path.join(ROOT, "public", "fonts");
const APK_ASSETS = path.join(ROOT, "android-app", "app", "src", "main", "assets");
const APK_FONTS = path.join(APK_ASSETS, "fonts");
const PAGE = fs.readFileSync(path.join(ROOT, "public", "hunt-mobile.html"), "utf8");

/** The page without the generated HuntCore bundle (bundled library code is not page styling). */
const OWN_MARKUP = PAGE.replace(/<!-- HUNT-CORE:BEGIN[\s\S]*?HUNT-CORE:END[^\n]*/, "");

/** family -> file, from the page's @font-face rules. */
function fontFaces(): Map<string, string> {
  const faces = new Map<string, string>();
  for (const m of PAGE.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const family = /font-family:\s*"([^"]+)"/.exec(m[1])?.[1];
    const src = /src:\s*url\("([^"]+)"\)/.exec(m[1])?.[1];
    if (!family || !src) throw new Error("an @font-face rule without a family or a url: " + m[1]);
    faces.set(family, src);
  }
  return faces;
}

describe("phone page fonts", () => {
  it("loads every face from a bundled file by relative URL", () => {
    const faces = fontFaces();
    expect([...faces.keys()].sort()).toEqual(["Hanken Grotesk", "JetBrains Mono", "Newsreader", "Space Grotesk"]);
    for (const [family, src] of faces) {
      // Relative, so it resolves from file:///android_asset/, /hunt-mobile.html and a demo base path.
      expect(src, family).toMatch(/^fonts\/[a-z0-9-]+\.woff2$/);
      expect(fs.existsSync(path.join(ROOT, "public", src)), `${family}: public/${src}`).toBe(true);
    }
  });

  it("asks no font host for anything", () => {
    expect(PAGE).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(PAGE).not.toMatch(/<link\b[^>]*rel=["']?(?:stylesheet|preconnect)/i);
    expect(PAGE).not.toMatch(/url\(\s*["']?https?:/i);
    expect(PAGE).not.toMatch(/@import/);
  });

  it("names only bundled faces (or system fallbacks) in its font tokens, and the body face is Hanken Grotesk in both looks", () => {
    const bundled = new Set(fontFaces().keys());
    const generic = /^(?:system-ui|-apple-system|BlinkMacSystemFont|ui-monospace|sans-serif|serif|monospace|inherit)$/;
    // Faces every phone or desktop has; they follow a bundled face and never need a download.
    const systemFaces = new Set([
      "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "SFMono-Regular", "Menlo", "Consolas", "Roboto Mono",
      "Droid Sans Mono", "Iowan Old Style", "Georgia",
    ]);
    const tokens = [...PAGE.matchAll(/--font-(sans|display|heading|mono|figure|chrono):\s*([^;]+);/g)];
    expect(tokens.length).toBeGreaterThanOrEqual(10);
    for (const [, name, value] of tokens) {
      if (value.trim().startsWith("var(")) continue;
      const families = value.split(",").map((f) => f.trim().replace(/^"|"$/g, ""));
      expect(bundled.has(families[0]), `--font-${name} leads with ${families[0]}`).toBe(true);
      for (const f of families.slice(1)) {
        expect(bundled.has(f) || systemFaces.has(f) || generic.test(f), `--font-${name}: ${f}`).toBe(true);
      }
    }
    const sans = tokens.filter(([, name]) => name === "sans").map(([, , value]) => value.split(",")[0].trim());
    expect(sans).toEqual(['"Hanken Grotesk"', '"Hanken Grotesk"']);
  });

  it("ships the same font files to the web copy and the APK, each family with its OFL licence", () => {
    const web = fs.readdirSync(WEB_FONTS).sort();
    expect(fs.readdirSync(APK_FONTS).sort()).toEqual(web);
    expect(web).toEqual([...new Set(fontFaces().values())].map((src) => path.basename(src)).sort());
    for (const file of web) {
      expect(fs.readFileSync(path.join(APK_FONTS, file)).equals(fs.readFileSync(path.join(WEB_FONTS, file))), file).toBe(true);
    }
    const licences: Record<string, string> = {
      "hanken-grotesk-latin.woff2": "OFL-HankenGrotesk.txt",
      "jetbrains-mono-latin.woff2": "OFL-JetBrainsMono.txt",
      "newsreader-latin.woff2": "OFL-Newsreader.txt",
      "space-grotesk-latin.woff2": "OFL-SpaceGrotesk.txt",
    };
    for (const file of web) {
      expect(licences[file], `no licence named for ${file}`).toBeDefined();
      const text = fs.readFileSync(path.join(APK_ASSETS, "licenses", licences[file]), "utf8");
      expect(text).toMatch(/SIL Open Font License, Version 1\.1/);
    }
  });

  it("the APK build fails if a page font is missing from the package", () => {
    const script = fs.readFileSync(path.join(ROOT, "android-app", "build-apk.sh"), "utf8");
    for (const file of fs.readdirSync(WEB_FONTS)) expect(script).toContain(`assets/fonts/${file}`);
  });
});

describe("phone page type floor", () => {
  it("sets no text under 12px, in a rule, an inline style or an SVG label", () => {
    const small: string[] = [];
    for (const m of OWN_MARKUP.matchAll(/font-size:\s*([\d.]+)px/g)) {
      if (Number(m[1]) < 12) small.push(m[0]);
    }
    // A size chosen in script ("9px" : "10px") is a quoted px literal next to font-size.
    for (const m of OWN_MARKUP.matchAll(/font-size:\$\{[^}]*\}/g)) {
      for (const px of m[0].matchAll(/([\d.]+)px/g)) if (Number(px[1]) < 12) small.push(m[0]);
    }
    for (const m of OWN_MARKUP.matchAll(/<text\b[^>]*font-size="([\d.]+)"/g)) {
      if (Number(m[1]) < 12) small.push(m[0]);
    }
    expect(small).toEqual([]);
    // Relative sizes could dip under the floor unseen: the page uses px only.
    expect(OWN_MARKUP).not.toMatch(/font-size:\s*[\d.]+(?:em|rem|%)/);
  });
});
