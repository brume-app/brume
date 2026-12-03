---
name: Brume
description: A backend drawn in 1px white line over a public-domain fog painting.
colors:
  rocher: '#100e13'
  ciel: '#cfd3e2'
  fond: '#eef0f4'
  surface: '#ffffff'
  sur-image: '#ffffff'
  texte-doux: '#4f5560'
  texte-doux-sombre: '#a3a9b4'
  trait: '#c9cdd6'
  trait-sombre: '#2f2e36'
  voile: 'rgb(16 14 19 / 0.36)'
  voile-leger: 'rgb(16 14 19 / 0.28)'
  type-texte: '#4a6a8e'
  type-nombre: '#8a5b2c'
  type-booleen: '#6a5a86'
  type-date: '#85506a'
  type-json: '#2f6670'
  type-enum: '#6e6328'
  type-relation: '#3e6b54'
  personne-1: '#b0482c'
  personne-2: '#2d5fa0'
typography:
  display:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: 'clamp(2.75rem, 1.6rem + 3.9vw, 4.75rem)'
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: '-0.02em'
  headline:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: '30px'
    fontWeight: 500
    lineHeight: 1
    letterSpacing: '-0.03em'
  title:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: '15px'
    fontWeight: 500
  body:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.5
  body-small:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: 500
  caption:
    fontFamily: 'Geist, system-ui, sans-serif'
    fontSize: '12px'
    fontWeight: 400
    lineHeight: 1.35
  code:
    fontFamily: 'Geist Mono, ui-monospace, monospace'
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.6
  code-small:
    fontFamily: 'Geist Mono, ui-monospace, monospace'
    fontSize: '11px'
    fontWeight: 400
rounded:
  none: '0px'
  pill: '999px'
  dot: '50%'
spacing:
  espace-1: '4px'
  espace-2: '8px'
  espace-3: '12px'
  espace-4: '16px'
  espace-5: '24px'
  espace-6: '48px'
  espace-7: '72px'
components:
  button-primary:
    backgroundColor: '{colors.sur-image}'
    textColor: '{colors.rocher}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    padding: '0 16px'
    height: '34px'
  button-primary-hover:
    backgroundColor: '{colors.ciel}'
    textColor: '{colors.rocher}'
  button-primary-ink:
    backgroundColor: '{colors.rocher}'
    textColor: '{colors.sur-image}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    padding: '0 12px'
    height: '26px'
  veil-panel:
    backgroundColor: '{colors.voile}'
    textColor: '{colors.sur-image}'
    rounded: '{rounded.none}'
    padding: '18px 20px 22px'
    width: '340px'
  veil-chip:
    backgroundColor: '{colors.voile}'
    textColor: '{colors.sur-image}'
    typography: '{typography.body-small}'
    rounded: '{rounded.none}'
    padding: '6px 10px'
  line-node:
    backgroundColor: '{colors.voile-leger}'
    textColor: '{colors.sur-image}'
    typography: '{typography.caption}'
    rounded: '{rounded.none}'
    padding: '8px 10px'
  canvas-node:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.rocher}'
    typography: '{typography.caption}'
    rounded: '{rounded.none}'
    width: '200px'
  canvas-node-row:
    textColor: '{colors.rocher}'
    typography: '{typography.code-small}'
    padding: '0 10px'
    height: '24px'
  type-dot:
    rounded: '{rounded.dot}'
    size: '6px'
  person-tag:
    backgroundColor: '{colors.personne-1}'
    textColor: '{colors.sur-image}'
    typography: '{typography.code-small}'
    rounded: '{rounded.none}'
    padding: '0 6px'
    height: '20px'
  index-row:
    textColor: '{colors.rocher}'
    typography: '{typography.body}'
    padding: '20px 0'
  code-block:
    backgroundColor: '{colors.rocher}'
    textColor: '{colors.fond}'
    typography: '{typography.code}'
    rounded: '{rounded.none}'
    padding: '20px 24px'
---

# Design System: Brume

## Overview

**Creative North Star: "The Drawing on the Fog"**

Brume draws a backend in thin white line over a Caspar David Friedrich painting. The paintings are the only imagery: public-domain, full-bleed, shown untouched. Over them sit 1px white traits, 6px dots and Bezier connectors that read as a data model sketched on the fog. White text never sits on the bare painting; it sits on a dark translucent veil, framed by the same 1px white line.

Between the paintings the page drops to flat paper, sky and ink sampled from the Wanderer: a white voice section with ruled index rows, a sky-blue band holding a square-cornered canvas demo, an ink band holding plain code. Density is low and type is quiet, Geist at two weights, Geist Mono for anything that is code. Depth comes from the painting against the veil against the line, never from shadows, blur, filters or CSS gradients.

The system rejects the SaaS hero of headline, gradient and screenshot card. The canvas itself, drawn in the same line language, is the proof.

**Key Characteristics:**

- Friedrich paintings full-bleed and untouched, with a painting credit on the image.
- 1px line as the only structural device: node borders, connectors, rules, frames.
- Dark veil behind every run of white text on a painting.
- Square corners everywhere; the pill belongs to the primary button, circles to dots.
- Geist 400/500 and Geist Mono; no third weight, no third family.
- Flat: no shadow, no blur, no filter, no gradient.

## Colors

A cold, low-chroma palette sampled from the Wanderer painting, with hue reserved for the canvas's own semantics.

### Primary

- **Rock Ink** (`rocher`): the near-black of the wanderer's rock. Body text, 1px rules on light surfaces, the ink band background, the in-canvas primary pill, text selection.

### Secondary

- **Fog Sky** (`ciel`): the pale blue of the sky above the fog. The canvas demo band background and the primary pill's hover state.

### Tertiary

- **Field-type hues** (`type-texte`, `type-nombre`, `type-booleen`, `type-date`, `type-json`, `type-enum`, `type-relation`): muted, one per field type, used only inside the canvas as the type label color and its 6px dot. `type-relation` also colors relation connectors.
- **Collaborator hues** (`personne-1`, `personne-2`): one per person on the canvas. Avatar squares, name tags, cursor and selection corners.

### Neutral

- **Pale Paper** (`fond`): page background, canvas board background, text on ink.
- **White Surface** (`surface`): voice section, canvas nodes, board bar.
- **On-Image White** (`sur-image`): every line, dot and text run drawn over a painting; the primary pill.
- **Soft Text** (`texte-doux`): secondary text on light surfaces (index detail, inactive tabs, node kind).
- **Soft Text on Ink** (`texte-doux-sombre`): paragraphs and code comments on the ink band.
- **Light Trait** (`trait`): 1px inner dividers on the canvas (node rows, board bar) and the board's cross grid.
- **Dark Trait** (`trait-sombre`): the quieter 1px border of the second code block on ink.
- **Veil** (`voile`): behind white text on a painting: framed panels, nav links, credits, footer.
- **Light Veil** (`voile-leger`): behind the line nodes of the hero drawing, so the painting reads through them.

### Named Rules

**The Veil Rule.** White text on a painting always sits on the veil (`voile`). Line nodes in the drawing use the lighter veil (`voile-leger`). The veil is local to the text; it never covers the whole painting.

**The Sampled Palette Rule.** The identity is ink, sky, paper and white. New hue enters only as canvas semantics (a field type or a collaborator), never as a brand accent.

## Typography

**Display Font:** Geist (with system-ui, sans-serif)
**Body Font:** Geist (with system-ui, sans-serif)
**Label/Mono Font:** Geist Mono (with ui-monospace, monospace)

**Character:** One neutral grotesk at two weights, with its mono twin for code. Large type is light and slightly tightened; small type carries most of the page.

### Hierarchy

- **Display** (400, `clamp(2.75rem, 1.6rem + 3.9vw, 4.75rem)`, 1.08, -0.02em): section titles of the voice and ink bands, balanced, max 1100px wide.
- **Headline** (500, 30px, 1, -0.03em): the title inside a veil panel on a painting.
- **Title** (500, 15px): the Brume wordmark in the nav.
- **Body** (400, 16px, 1.5): running text and index-row terms (terms at 500); ink paragraphs max 420px.
- **Body small** (400, 13px, 1.4): veil panel sentence, nav links, captions, index detail.
- **Label** (500, 13px): button text.
- **Caption** (400, 12px, 1.35): painting credits, footer, node text.
- **Code** (Geist Mono 400, 13px, 1.6): code blocks. **Code small** (Geist Mono, 11px): node rows, field types, name tags, routes. The status line in a veil panel is prose: Body small, like the panel sentence.

### Named Rules

**The Two Weights Rule.** Geist runs at 400 and 500 only. Hierarchy comes from size and space, not from bold.

**The Code Is Mono Rule.** Field names, field types, routes, file trees and collaborator tags are set in Geist Mono. Prose never is, and a status line is prose.

## Layout

Full-width bands stacked vertically: painting hero (min `max(100svh, 640px)`), voice on white, canvas on sky, export on ink, painting close (same min height). Horizontal page margin is 24px (`espace-5`) at every width; text in veil chips is shifted by its own padding so it still lands on the 24px line.

Spacing follows the scale 4, 8, 12, 16, 24, 48, 72px. Bands use 72px vertical padding (48px on small screens; the sky band uses 80px desktop, 64px top on small screens). Above 1040px the voice band holds a 760px minimum height and the ink band 720px, with its text column spaced 94px and its code column 130px apart so the two code blocks sit on the comp's offsets. Component internals use 6px, 10px and 20px steps (veil chips, node padding, index-row and code padding).

On paintings, elements are placed absolutely against the corners: nav top, veil panel bottom-left (hero) or top-left (close), credit bottom-right. The voice band's index is a three-column ruled grid (240px term, then two equal columns). The ink band is a two-column grid (up to 640px text, up to 656px code) with a 48px gap.

Breakpoints: at 1180px the canvas board scrolls horizontally in place; at 1040px the hero drawing pins to the right margin and the ink band stacks; at 760px nav links (except the wordmark) hide, the hero drawing becomes a stacked column joined by a vertical 1px line, the hero veil panel lifts to 84px from the bottom so the painting credit stays visible, left-aligned beneath it, index rows stack, and canvas nodes stack with vertical relation lines. The collaborator squares stay in the board bar, and the moving cursor is kept between the User and Order nodes.

## Elevation & Depth

Brume is flat. There is no `box-shadow`, no `filter`, no `backdrop-filter` and no CSS gradient anywhere. Depth has three layers only: the painting, the veil laid locally over it, and the 1px line drawn on top. On flat bands, separation comes from the band color change (white, sky, ink) and from 1px rules.

### Named Rules

**The Flat Fog Rule.** The fog lives in the painting, not in CSS. Never blur, dim, tint or filter a painting, and never add a shadow to lift an element; frame it with a 1px line instead.

## Shapes

Corners are square: panels, nodes, chips, avatars, tags, code blocks and the canvas board have no radius. Two round forms exist and only these: the pill (999px) for the primary button, and the circle for dots (6px field-type dots, 3px-radius connector terminals). Borders are 1px solid: white on paintings, ink on light surfaces, `trait` for inner dividers. Connectors are cubic Bezier curves, 1px, ending on a dot at each end. Selection is drawn as four 8px corner brackets in the collaborator's color, not as a box.

## Components

### Buttons

- **Shape:** pill (999px).
- **Primary:** white fill, ink label (Label, 13px 500), 34px tall, 16px horizontal padding. Used on paintings and in the nav: "View on GitHub".
- **Hover / Focus:** hover fills with Fog Sky over 0.2s on the out-expo curve; focus is a 2px solid Rock Ink outline at offset 0, an ink ring on the white pill that reads on any painting. Other links on paintings keep the default 2px `currentColor` outline offset 2px.
- **Primary on light (canvas):** ink fill, white label, 26px tall, 12px padding. It is the builder's own primary action ("Export project") inside the canvas demo, and the only other pill.

### Veil Panel (signature)

- **Style:** 1px white border on `voile`, square, up to 340px wide, 18px 20px 22px padding, 16px gap. Headline title, one Body small sentence, an optional status line in the same Body small (pulled 8px closer to the sentence), then the primary pill.
- **Use:** the only container for headline text on a painting (hero bottom-left, close top-left).

### Veil Chip

- **Style:** `voile` behind a short white text run (nav links, painting credit, footer), 6px 10px padding, no border.

### Line Node (signature)

- **Style:** 1px white border on `voile-leger`, square. Head row (8px 10px, name at 500, kind right-aligned), field rows in Code small with a 1px white divider at 60% opacity. Joined by 1px white Bezier connectors with 3px-radius white dots.
- **Motion:** connectors draw themselves once on load (`stroke-dasharray` 400, `stroke-dashoffset` 400 to 0, 1.4s, out-expo, 0.3s delay); dots fade in (0.6s). Both are skipped under `prefers-reduced-motion`.

### Canvas Node

- **Style:** white surface, 1px ink border, square, 200px wide. Head row like the line node with the kind in Soft Text; field rows 24px tall in Code small, divided by 1px `trait`. The field type is colored by its type hue and preceded by a 6px dot.
- **Collaboration:** a selected node gets four corner brackets and a name tag in the collaborator's color; a crosshair cursor (1px, 20px) carries a name tag and drifts slowly (7s, alternating), stopped under reduced motion.

### Canvas Board

- **Style:** `fond` background with a 48px grid of 6px `trait` crosses, 1px ink border, square. A 40px white bar on top holds the wordmark, project name, Data/API tabs (active tab: ink text with a 1px ink underline), 20px collaborator squares and the ink pill.

### Index Rows

- **Style:** a definition list ruled by 1px ink lines at top and bottom of each row, 20px vertical padding; term at 500, description in Body, technical detail in Soft Text with code in mono.

### Code Blocks

- **Style:** on ink, 1px `fond` border (the second block uses `trait-sombre`), square, 20px 24px padding, Code type, comments in Soft Text on Ink. Scroll horizontally when needed.

### Navigation

- **Style:** absolute over the hero painting, 18px from the top. Left: wordmark and section anchors in a veil chip, 28px apart, Body small, underline on hover. Right: the primary pill. Below 760px only the wordmark and pill stay.

## Do's and Don'ts

### Do:

- **Do** show Friedrich paintings full-bleed with `object-fit: cover` and credit them on the image (Caption, on a veil chip).
- **Do** put every run of white text on a painting on the veil (`voile`), and frame headline text in a veil panel with a 1px white border.
- **Do** draw structure in 1px lines: white on paintings, ink on light surfaces, `trait` for inner dividers.
- **Do** end every connector with a dot at both ends, and keep connectors as cubic Bezier curves.
- **Do** set code names, field types and routes in Geist Mono; keep status lines in Geist, as prose.
- **Do** keep page margins at 24px and use the 4/8/12/16/24/48/72 spacing scale.
- **Do** stop all decorative motion under `prefers-reduced-motion`.

### Don't:

- **Don't** blur, tint, dim or filter a painting; never lay a full-bleed overlay on it.
- **Don't** use `box-shadow`, `filter`, `backdrop-filter` or CSS gradients.
- **Don't** round a corner. The pill is for the primary button only; circles are for dots only.
- **Don't** use a Geist weight other than 400 or 500.
- **Don't** add a brand accent hue; hue is only for field types and collaborators on the canvas.
- **Don't** place white text directly on a painting without the veil.
