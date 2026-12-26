# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner and a few other pilots, sharing one passphrase.
They check a medicine on a phone, about equally in a bright pharmacy and in a dim hotel room or at
home, often while unwell.

## Product Purpose

Answers whether a medicine is acceptable for flying duties under SACAA rules (SA-CATS 67, Table A1).
Success: a pilot finds the medicine, reads the status and the wait without misreading either, and can
see the source wording behind it. It is a reference, not clearance to fly. The DAME decides.

## Operating Context

Search by brand or ingredient, then read one result. Works offline after unlocking once.

## Capabilities and Constraints

- Three results: acceptable, Ask DAME, not acceptable.
- Acceptable only when Table A1 states no wait or condition. Acceptable with a wait or condition
  shows Ask DAME with the wait and the source wording. Exception: NSAIDs and non-sedating
  antihistamines show Acceptable with the condition clearly noted.
- Anything unknown, unmapped, uncertain, or with a dose or route that cannot be checked is Ask DAME.
- A combination product takes the most restrictive status of its ingredients.
- Grounding periods are shown only where the source states them clearly.
- Every result shows source wording, rule version and medicine data date.
- Plain JS, no build step, GitHub Pages, public repo, encrypted data only.
- See CLAUDE.md for the full safety and privacy rules.

## Brand Commitments

- Cleanest, simplest, easiest to read. Light or dark following the phone.
- Red, amber and green only ever mean medicine status.
- Plain language, no em dashes.
- Never sold or marketed. Copy nothing from skyscript.co.za.

## Evidence on Hand

- private/Document SA-CATS 2 of 2025.pdf (not committed).
- data/sample.json: invented medicines, labelled on screen. No real medicine data yet.

## Product Principles

- Doubt resolves to Ask DAME.
- The status and any wait are read together, never one without the other.
- Show the source, not just the verdict.
- Simple over featureful.

## Accessibility & Inclusion

Readable on a phone in bright and dim light. Status is always written in words, never colour alone.
