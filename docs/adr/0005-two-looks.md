# ADR-0005: Looks on one set of colour tokens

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
  for small clock times (key caps moved to the body face on 2026-12-09, so a look change never resizes the Search button). This supersedes the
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

## Amendment: four looks on the desktop (2026-12-09)

The same token system now carries two more looks, on the
desktop app only:

- **Ember** is the new default: graphite grounds, warm
  ivory ink and one signal orange taken from the logo's
  dot, with softened quest colours so the orange is the
  only loud colour. It keeps Neon's structure without the
  glows.
- **Journal** is a light look the user can switch to:
  daylight paper, white cards, near-black ink, print-ink
  quest colours and Newsreader titles. It needed no
  component changes because Tailwind's `white` and `black`
  were already tokens: Journal inverts them (`white` is
  dark ink, `black` is white), so `border-white/10` is a
  dark hairline, `bg-black/30` wells read as white fields,
  and text on a filled button is white. Its neutral and
  slate ramps are inverted the same way.

`[data-theme="ember"]` and `[data-theme="journal"]` live
beside Dawn in `globals.css`; `:root` (no attribute) is
still Neon, and the head script now always writes a look,
the default one when nothing valid is saved. The top bar's
two-way toggle became a menu of all four
(`LookMenu`), and the command palette offers the three you
are not on.

The phone page and the Android widgets still draw only
Neon and Dawn (`WidgetLook`): a phone that reads an
unknown value falls back to Neon, and the widget colour
test still compares only the `:root` and Dawn blocks.
Adding Ember or Journal there means a phone token block,
widget colours and layout twins, and a new APK.

Two related per-device desktop choices sit beside the look
and, like it, are never synced: where the view tabs are
(`hunt-nav-placement`: the top bar, or docked as a side
rail by dragging the tabs to the left edge, wide windows
with a mouse only) and how Home draws today
(`hunt-home-day-view`: the hourly timeline or the 24-hour
day dial).
