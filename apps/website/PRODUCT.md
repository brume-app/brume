# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML and CSS, no framework, no build step. Files in `apps/website/public`, served by an assets-only Cloudflare Worker (`apps/website/wrangler.jsonc`), deployed by Cloudflare Workers Builds on every merge to `main` (issue #158).

## Users

Developers, from beginners to experienced, who need a backend for a project and would rather design it than write the boilerplate by hand. On this page they are evaluating what Brume is and whether to follow it.

## Product Purpose

Brume is a visual backend builder. You design a data model on a canvas (models, fields, relations, then API routes), and Brume exports a ready-to-run backend project. The landing page explains what Brume is, shows how it works (canvas, then generated backend) and sends visitors to the GitHub repo.

## Positioning

The backend is drawn, not written: the canvas is the source of truth, and the export is plain code the user owns. The generated backend is Express 5 + TypeScript + Zod with Prisma (ADR-009, ADR-010). The canvas is collaborative in real time.

## Operating Context

Visitors arrive from the GitHub repo, school (Epitech) presentations and links shared by the team. Brume is an open-source project (AGPL-3.0) built by a team of four students.

## Capabilities and Constraints

- Canvas with two tabs: Data (models, fields, relations) and API (routes that point to models).
- Field types: string, number, boolean, date, json, enum, plus relations.
- Export of a generated backend project; the generated code belongs to the user.
- Real-time collaboration (several cursors on one canvas).
- Status: early development, not usable yet. The page says so in one discreet line.
- No hosted app yet: the main call to action goes to the GitHub repo (https://github.com/brume-app/brume).
- Language: English.
- Undecided: domain name (not bought), final copy (placeholders for now), logo, pricing (none; do not show any).

## Brand Commitments

- Name: Brume.
- Visual identity is fixed by the Design System artifact "Brume" and the approved "Vitrine" comp on the board "Brume — planche de directions": Friedrich paintings full-bleed, thin 1px white line nodes and connectors, Geist and Geist Mono, square corners, palette sampled from the Wanderer painting, no blur.
- Voice: short sentences, technical, few words. Exact button verbs. Code names in code font. No superlatives, no exclamation marks, no emoji, no comma lists ending on a comma.
- Copy: neutral placeholders until the team writes the real text. Do not write marketing copy.

## Evidence on Hand

- Paintings, public domain: Caspar David Friedrich, "Wanderer above the Sea of Fog" (1818) and "The Monk by the Sea" (1808–1810).
- README, ADRs in `docs/adr`, the builder in `apps/builder`.
- No users, testimonials, metrics, customers or press. Do not invent any.

## Product Principles

1. Show the canvas, then the code: the page proves the mechanism instead of describing it.
2. Say only what is true today: no claims about features that do not exist yet.
3. Few words: the image and the product carry the page.
4. The visitor owns the output: say that the generated code is theirs.
