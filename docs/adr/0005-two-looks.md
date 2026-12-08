# ADR-0005: Two looks on one set of colour tokens

Status: Accepted · Date: 2026-11-22

## Context

Hunt shipped one look: near-black with neon cyan and green
glows, Space Grotesk and JetBrains Mono. A second look,
Dawn, takes its palette from the logo instead: blue-hour
grounds, cream text and the logo's gold sun as the only
accent. Some people prefer the original, so the user picks.

Colours were written as hex literals across 25 components
and the phone page, so a second look could not be added
without touching every one of them.

## Options considered

- **Two stylesheets.** Duplicates every rule; they drift.
- **A React theme context.** Re-renders the tree on change
  and does nothing for the phone page.
- **CSS custom properties on `<html>`.** Both apps already
  style through CSS, and swapping one attribute repaints
  without any re-render.

## Decision

Every colour is a token on `:root`, written as `R G B`
channels so Tailwind can add opacity (`bg-accent/20`).
`:root` and `[data-theme="neon"]` hold the original values.
`[data-theme="dawn"]` redefines the same names. Glows and
font faces are tokens too. Dawn sets the glows to `none`.

- Desktop: tokens in `src/app/globals.css`, mapped to
  Tailwind names in `tailwind.config.ts`. Tailwind's
  `white`, `black`, `neutral` and `slate` resolve to
  tokens, so existing classes follow the look.
- Phone: the same names in the `:root` block of
  `public/hunt-mobile.html`.
- Android widgets: RemoteViews cannot read CSS, so
  `res/values/colors.xml` mirrors the tokens as
  `widget_neon_*` and `widget_dawn_*`, and every widget
  layout has a `_neon` and a `_dawn` twin with the same
  view ids. The widget snapshot carries the look name and
  `WidgetLook.java` picks the set. A test keeps the colours
  equal to both CSS token blocks and the twins in step.
  Font faces: a widget's `TextView` cannot load
  `res/font` (the launcher inflates it with a restricted
  context), so the display type (the day title, the
  Stats figure) is drawn into a bitmap in the look's
  bundled face (`WidgetDisplayText`, OFL licences in
  `assets/licenses/`); body text uses the system sans.
- Roles (`accent`, `success`, `warning`, `danger`, `now`)
  are separate from quest colours (`q-cyan` … `q-lime`).
  In Neon they share values; in Dawn they do not.
- Quest colour keys stored in data are unchanged.

The choice is per device and is not synced. It is kept
under `hunt-look` in `localStorage`. An inline script in
the document head applies it before first paint, so the
page never flashes the other look.

## Consequences

- New UI uses token classes (`bg-surface`, `text-accent`).
  A hex literal in a component is a review finding.
- Look-only details (Dawn's serif titles and Focus sun
  arc, Neon's Focus track) hang off `[data-theme]` in CSS
  rather than branches in components. Both Focus pieces
  render, and CSS shows the one for the look.
- Each look has its own Focus progress (2026-12-04). The
  Neon stage was a bare clock while Dawn's sun arc showed
  the hour passing, so Neon gained a hairline track with
  five-minute ticks and a glowing head in the accent. It
  reads the same hour progress as the arc
  (`focusHourProgress`: tasks have no planned duration, so
  each hour is one pass and the next starts from the left).
  Both are decoration (`aria-hidden` on the track) and give
  way to the clock below 560px of height.
- Large display figures take `.display-figure`. In Neon it
  sets them in the numeric face, because Space Grotesk's 1
  is a narrow flagged stem and the bundled font has no
  plain-one feature (its `tnum` one keeps the flag and adds
  a foot). Dawn keeps its faces.
- Section labels are sentence case in both looks
  (2026-11-25). Tracked capitals read as template chrome
  rather than Neon's character, which lives in the palette,
  the glows, the Focus track and the mono figures. The phone keeps the
  `--label-case` and `--label-track` tokens, now `none` and
  `0` in both looks.
- One body face (2026-12-08). The desktop set everything
  in Space Grotesk while the phone used Inter for body
  text, so the two apps read as different products, and
  most small text sat in a display face. Now the body face
  is Hanken Grotesk in both looks and on both devices. A
  look changes only its heading face (Space Grotesk in
  Neon, Newsreader in Dawn), and Neon keeps JetBrains Mono
  for small clock times and key caps. This supersedes the
  two points above about figures: `.display-figure` uses
  the body face with tabular digits in both looks, and so
  does Neon's Focus clock (Dawn's clock stays in its
  serif; both read the `--font-chrono` token). Mono figures at display size drew a slashed zero
  ("0.0h", "0/0"), which read as a terminal, and the
  flagged 1 that sent Neon to the mono face was Space
  Grotesk's, which no longer draws figures.
- The phone bundles its faces as `woff2` files beside the
  page (`public/fonts/`, mirrored in the Android assets)
  and requests nothing from a font host, so it looks the
  same offline. A test keeps the two folders identical.
- Two devices can show different looks. That is intended.
