---
name: ThaiPHC Portal
description: Clinical public-health data quality audit console for Song District (Phrae 54 / Song 5406) Village Health Volunteers.
colors:
  primary: "#0f766e"
  primary-hover: "#115e59"
  primary-foreground: "#ffffff"
  primary-soft: "#f0fdfa"
  ring: "#0f766e"
  destructive: "#b91c1c"
  destructive-foreground: "#ffffff"
  background: "#f8fafc"
  foreground: "#0f172a"
  card: "#ffffff"
  muted: "#f1f5f9"
  muted-foreground: "#475569"
  border: "#e2e8f0"
  input: "#64748b"
  critical-bg: "#fef2f2"
  critical-border: "#fca5a5"
  critical-fg: "#991b1b"
  warning-bg: "#fffbeb"
  warning-border: "#fcd34d"
  warning-fg: "#92400e"
  clean-bg: "#ecfdf5"
  clean-border: "#6ee7b7"
  clean-fg: "#065f46"
  missing-bg: "#eef2ff"
  missing-border: "#c7d2fe"
  missing-fg: "#3730a3"
  info-bg: "#eff6ff"
  info-border: "#93c5fd"
  info-fg: "#1e40af"
  paused-bg: "#fff7ed"
  paused-border: "#fdba74"
  paused-fg: "#9a3412"
typography:
  display:
    fontFamily: "Fira Code, ui-monospace, SFMono-Regular, monospace"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  headline:
    fontFamily: "IBM Plex Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.02em"
  title:
    fontFamily: "IBM Plex Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0em"
  body:
    fontFamily: "IBM Plex Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "IBM Plex Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0.025em"
  mono:
    fontFamily: "Fira Code, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
    fontFeature: "tnum"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  base: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.primary-foreground}"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.destructive-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "44px"
  input-field:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
    height: "44px"
  card-surface:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "20px"
  nav-pill-active:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
    height: "44px"
  badge-critical:
    backgroundColor: "{colors.critical-bg}"
    textColor: "{colors.critical-fg}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  badge-clean:
    backgroundColor: "{colors.clean-bg}"
    textColor: "{colors.clean-fg}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
---

# Design System: ThaiPHC Portal

## Overview

**Creative North Star: "The Clinical Ledger"**

ThaiPHC Portal is designed as a calm, clinical, scannable public-health ledger for Song District Public Health Office (`จ.แพร่ 54 / อ.สอง 5406`) `District Operator`s auditing ~1,571 active Village Health Volunteer (`อสม.`) records. Every visual decision serves operational speed, numerical precision, and PDPA safety during monthly allowance-readiness cycles—never ornament.

The interface stays intentionally light-mode primary (`color-scheme: light`) for extended daytime office legibility across bright clinic and district workstations. Surfaces rely on crisp `1px` hairlines and cool slate tonal separation so that genuinely urgent signals—allowance-blocking `Critical` `Quality Defect`s, unassigned health-service records, `Missing in Source` preservation notices, and high-sensitivity `Full Audit Export` or `PII_REVEAL` boundaries—command attention immediately without competing with chrome.

Decorative gradients, glassmorphism, emojis used as UI icons, one-sided accent stripes on rounded cards, and color-only status indicators are explicitly rejected. Companion workspace screen specs live under [docs/design/](./docs/design/) ([quality-dashboard.md](./docs/design/quality-dashboard.md), [volunteer-audit.md](./docs/design/volunteer-audit.md), [manual-sync.md](./docs/design/manual-sync.md)), alongside domain terminology in [GLOSSARY.md](./GLOSSARY.md).

**Key Characteristics:**

- **Calm, Clinical, Scannable:** Cool slate paper canvas (`#f8fafc`) and pure white ledger cards (`#ffffff`) keep visual noise low so defects stand out pre-attentively.
- **Restrained and Decisive Components:** Controls stay compact and unornamented while making interactivity, `Critical` defects, and PDPA sensitivity unmistakable.
- **Four-Cue Status Redundancy:** Every status or sensitivity state combines semantic color (`≥4.5:1` WCAG 2.1 AA), a `lucide-react` outline icon, a standardized monospace code, and clear Thai operational copy.
- **Thai-First Typographic Legibility:** `IBM Plex Sans Thai` with a strict `12px` floor and generous line-height (`≥1.45`) prevents Thai stacked vowels and tone marks from clipping, paired with tabular `Fira Code` numerals.

## Colors

A restrained clinical teal primary anchors navigation and safe actions on a cool-slate neutral ledger, while six WCAG 2.1 AA-verified semantic triads isolate defects, sync states, and PDPA boundaries without ever relying on color alone.

### Primary

- **Clinical Deep Teal** (`colors.primary`): Primary CTAs (`เริ่ม Incremental Sync`, `ส่งออก Excel`), active focus rings (`colors.ring`), text-selection highlight background (`5.47:1` with white), input caret color, and primary icons.
- **Deep Pine Teal** (`colors.primary-hover`): Hover state for primary buttons (`7.58:1` with white), active navigation pill background in `TopNavShell`, and high-contrast text on `Clinical Wash`.
- **Clinical Wash** (`colors.primary-soft`): Soft teal tint for the top navigation pill tray, active profile tabs, `Safe Handoff Export` safe-mode card, and pre-authorization `SessionStatus` backdrop (`7.27:1` with `Deep Pine Teal`).
- **Destructive Crimson** (`colors.destructive`): Reserved strictly for irreversible or high-sensitivity actions—most notably the `Full Audit Export` confirmation CTA (`6.47:1` with white).

### Neutral

- **Cool Slate Paper** (`colors.background`): Application canvas beneath all workspaces, giving crisp separation to elevated white ledger cards.
- **Pure Ledger White** (`colors.card` / `colors.primary-foreground`): Card, table, drawer, and modal surfaces, plus foreground text on solid primary and destructive controls.
- **Ledger Ink** (`colors.foreground`): Primary text for headings, volunteer names, active KPI figures, and table data (`17.06:1` on canvas, `17.85:1` on white).
- **Slate Surface** (`colors.muted`): Sticky table headers, masked identifier chips in drawers, secondary filter panels, and zero-count neutral tiles.
- **Administrative Slate** (`colors.muted-foreground`): Secondary labels, timestamps, column headers, muted zero defect counts, and helper descriptions (`7.58:1` on white, `6.92:1` on `Slate Surface`).
- **Hairline Slate** (`colors.border`): Structural `1px` separators for cards, table rows, section dividers, and dialog headers.
- **Control Stroke Slate** (`colors.input`): High-contrast `1px` borders (`4.76:1` on white, exceeding WCAG 1.4.11 `3:1`) for inputs, selects, copy buttons, and secondary action buttons.

### Semantic Status Triads (Surface / Border / Foreground)

- **Allowance Alert Crimson** (`colors.critical-bg` / `colors.critical-border` / `colors.critical-fg` — `7.60:1`): `CRITICAL` `Quality Defect`s, Dashboard Critical Hero banner, unassigned health-service rows (`ยังไม่ระบุหน่วยบริการ`; muted `ไม่ระบุ` when the severity is `NOT_CHECKED`), failed sync alerts, and `Full Audit Export` compliance callouts.
- **Review Caution Amber** (`colors.warning-bg` / `colors.warning-border` / `colors.warning-fg` — `6.84:1`): `WARNING` cross-section/training defects, `STAGING` environment badge, `Full Refresh` caution indicators, and the warning about a citizen ID or bank account typed into a `Tracking Note`.
- **Verified Clean Emerald** (`colors.clean-bg` / `colors.clean-border` / `colors.clean-fg` — `7.29:1`): `CLEAN` / `RESOLVED` / `COMPLETED` states, Dashboard `CRITICAL (0 คน)` milestone hero, clean sync completion banner, and `AWAITING_SYNC_VERIFY` tracking notes.
- **Preserved Registry Indigo** (`colors.missing-bg` / `colors.missing-border` / `colors.missing-fg` — `8.88:1`): `Missing in Source` (`MISSING_IN_SOURCE`) records preserved in D1 when absent from upstream active assignments—distinct from errors so operators never confuse disappearance with deletion. `Retired` (`RETIRED`) records need no action, so they use the neutral muted slate with `UserX` instead, and so does their `NOT_CHECKED` severity, with `CircleMinus`.
- **Active Sync Cobalt** (`colors.info-bg` / `colors.info-border` / `colors.info-fg` — `8.01:1`): Active `RUNNING` sync status, queued counters, `LOCAL` environment badge, `NOTIFIED_FACILITY` tracking notes, and live operational hints.
- **Paused Queue Terracotta** (`colors.paused-bg` / `colors.paused-border` / `colors.paused-fg` — `6.88:1`): `PAUSED` / `STALE_LOCK` sync banners, partial-failure sync completion callouts, active `PII_REVEAL` inline confirmation & revealed-state banners, and `FACILITY_FIXING` tracking notes.

### Named Rules

- **The Four-Cue Redundancy Rule.** Never encode severity, sync state, or export sensitivity with color alone; always pair the semantic color triad with a `lucide-react` outline icon (`aria-hidden="true"`), a standardized code or `sr-only` severity label, and a clear Thai operational label.
- **The Zero-Noise Rule.** When a defect, pending, or failure counter equals `0` in breakdown tables or sync stat tiles, demote it to `Administrative Slate` (`colors.muted-foreground`) on a neutral surface so non-zero problems pop pre-attentively.
- **The PDPA Chromatic Boundary Rule.** `Safe Handoff Export` (external `รพ.สต.`) stays in `Clinical Deep Teal` / `Clinical Wash`; `Full Audit Export` (internal สสอ., unmasked PII) switches unmistakably to `Allowance Alert Crimson` / `Destructive Crimson`; live per-volunteer `PII_REVEAL` uses `Paused Queue Terracotta`.

## Typography

**Display / Numeric Font:** `Fira Code` (fallback: `ui-monospace, SFMono-Regular, monospace`), loaded at weights `400`, `500`, `600` via `<link rel="preconnect">` + stylesheet in `index.html`.
**Body / UI Font:** `IBM Plex Sans Thai` (fallback: `system-ui, -apple-system, sans-serif`), loaded at weights `400`, `500`, `600`, `700` (weight `300` intentionally omitted).
**Label / Mono Font:** `Fira Code` with `tabular-nums` for all identifiers, counts, percentages, timestamps, and standardized status codes.

**Character:** Clinical geometric clarity tuned for dense Thai administrative names paired with rigid monospace alignment so 13-digit masked citizen IDs, 6-digit subdistrict codes (`540601`–`540608`), and KPI columns align effortlessly down every ledger column.

### Hierarchy

- **Display** (`700`, `2.25rem` / `36px`, line-height `1.1`, tracking `-0.02em`, `tabular-nums`): Primary Critical Hero count on Quality Dashboard; secondary KPI cards step down to `1.5rem` (`24px`, `700`).
- **Headline** (`600`, `1.25rem`–`1.5rem` / `20px`–`24px`, line-height `1.35`, tracking `-0.02em`): Workspace `<h1>` titles (`ภาพรวมคุณภาพข้อมูล อสม. — อ.สอง (5406)`, `ตรวจสอบรายชื่อ อสม.`, `ซิงก์ข้อมูล ThaiPHC`).
- **Title** (`600`, `1rem`–`1.125rem` / `16px`–`18px`, line-height `1.45`): Section `<h2>`/`<h3>` card headers, drawer titles, and modal headings.
- **Body** (`400`–`500`, `0.875rem` / `14px`, line-height `1.5`, `leading-relaxed` on multi-line notes): Table cell names, locations, form textareas, and operational descriptions (`65–75ch` max measure on prose blocks).
- **Label** (`600`, `0.75rem` / `12px`, line-height `1.45`, tracking `0.025em` uppercase on table headers): Table column headers, status badges, filter chips, and metadata captions.
- **Mono** (`500`–`600`, `0.75rem` / `12px`, line-height `1.45`, `tabular-nums`): `osm_code`, masked/revealed `citizen_id`, `bank_account_number`, subdistrict/facility codes, percentages, and Bangkok `DD/MM/YYYY HH:mm` timestamps.

### Named Rules

- **The Thai Diacritic Floor Rule.** Never render Thai UI text smaller than `12px` (`text-xs`) or tighter than `1.45` line-height so stacked Thai vowels and tone marks (`่ ้ ๊ ๋ ุ ู`) never clip across dense table rows or cards.
- **The Tabular Ledger Rule.** Every numeric KPI, count, percentage, timestamp, and identifier MUST use `Fira Code` with `tabular-nums` so columns remain vertically scannable during live updates and sorting.

## Layout

ThaiPHC Portal uses a single-column sticky-shell layout centered within a `1440px` maximum container (`px-4 py-4` mobile, `px-6 py-6` from `640px`, vertical section rhythm `20px`). Spatial density is calibrated to `8/10` (`4px`–`32px` scale) for widescreen desktop auditing (`1280px`–`1440px`) while staying overflow-free down to `375px` mobile.

- **Sticky Shell Offset:** `--header-height` is `136px` below `1024px` (2-row stacked identity + 3-column tab bar) and `64px` from `1024px` upward (single-row desktop header). `html` sets `scroll-padding-top: calc(var(--header-height) + 20px)` so keyboard-focused anchors never hide behind the sticky bar.
- **Quality Dashboard (`/`):** Stacked Context & Filter Strip → full-width Critical Hero (or green `CRITICAL 0` milestone / neutral empty-scope banner) + 4-column KPI grid (`grid-cols-2 lg:grid-cols-4`) → 12-column analytical split (`xl:col-span-7` Top Missing Fields + `xl:col-span-5` Subdistrict Breakdown) → full-width Health Service Breakdown table with unassigned facilities pinned to Row 1.
- **Volunteer Audit Workspace (`/volunteers`):** Filter Bar (4-column primary grid + progressive `<details>` secondary filters + removable filter chips) → paginated 8-column audit table (`25`/`50`/`100` rows/page) with sticky first/last columns (`lg:sticky`) on desktop (`≥1024px`) and compact inline triage metadata inside Column 1 below `1024px`.
- **Manual Sync Console (`/sync`):** Full-width Live Sync Status & Progress Console → 3-column Sync Mode Launcher grid (`Incremental Sync`, `Subdistrict Refresh`, `Full Refresh`) → expandable Sync Run History with inline `FailedQueueInspector`.

## Elevation & Depth

This system is **Flat-by-Default & Hairline-Structured**. Primary workspaces sit flat on the cool-slate canvas and establish hierarchy through `1px` `Hairline Slate` borders and white card surfaces rather than heavy drop shadows. Subtle ambient elevation appears only to ground main cards, while pronounced depth is reserved strictly for interrupting overlays (drawers and confirmation modals) over a darkened scrim.

### Shadow Vocabulary

- **Card Grounding (`--shadow-card`):** `box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05)` — subtle grounding under top-level KPI cards, filter bars, tables, and the sticky navigation header.
- **Right-Docked Drawer (`--shadow-drawer`):** `box-shadow: -8px 0 24px rgba(15, 23, 42, 0.12)` — directional left-cast shadow separating slide-over drawers (`VolunteerDetailDrawer`, `OperationalHelpDrawer`) from the workspace scrim.
- **Centered Modal (`shadow-xl`):** Soft omnidirectional elevation paired with a `rgba(15, 23, 42, 0.45)` backdrop scrim for high-stakes interrupting dialogs (`DualModeExportModal`, `FullRefreshConfirmDialog`, `SyncLeaveGuardDialog`).

### Named Rules

- **The Hairline-First Rule.** Separate resting data sections with `1px` `Hairline Slate` borders, background tone shifts (`Cool Slate Paper` vs `Pure Ledger White`), and spacing before reaching for drop shadows; reserve strong shadows exclusively for overlay layers.

## Shapes

Form language is crisp, restrained, and strictly proportional to component hierarchy—never pill-heavy on structural containers and never sharp-brutalist:

- **Small (`6px` / `rounded-md`):** Compact badges, status pills, tab buttons, header utility controls, and inline copy buttons.
- **Medium (`8px` / `rounded-lg`):** Primary/secondary buttons, form inputs, `<select>` dropdowns, navigation pills, and callout banners.
- **Large (`12px` / `rounded-xl`):** Top-level workspace cards, tables, modals, and the navigation pill tray (`16px` / `rounded-2xl` reserved solely for the centered `SessionStatus` auth card).
- **Border Discipline:** Full uniform `1px` borders around cards and inputs (`2px` `Clinical Deep Teal` border only on the default `Incremental Sync` card or active export mode selector). One-sided accent bars (`border-l-4` / `border-t-4`) on rounded containers are prohibited.

## Components

Component philosophy: **"Restrained and decisive"** — every control stays visually quiet at rest, commits unmistakably on hover/focus (`transition-colors duration-150`, `2px` `Clinical Deep Teal` focus ring with `2px` offset, `motion-reduce:transition-none`), and protects touch/pointer ergonomics (`min-h-11` / `44px` on primary actions and form controls).

### Buttons

- **Shape:** Gently curved edges (`8px` radius, `rounded-lg`) for primary/modal/toolbar buttons; compact `6px` (`rounded-md`) for dense inline controls.
- **Primary:** `Clinical Deep Teal` (`#0f766e`) fill with white `14px` medium/semibold text, `min-h-11` (`44px`), horizontal padding `14px`–`16px`; transitions to `Deep Pine Teal` (`#115e59`) on hover.
- **Secondary:** `Pure Ledger White` (`#ffffff`) surface with `1px` `Control Stroke Slate` (`#64748b`, `4.76:1`) border and `Ledger Ink` text; shifts to `Slate Surface` (`#f1f5f9`) on hover.
- **Destructive:** `Destructive Crimson` (`#b91c1c`) fill with white text, reserved strictly for `Full Audit Export` confirmation; dims to `90%` on hover (`5.58:1`).
- **Inline Copy (`CopyValueButton`):** Compact `min-h-8 min-w-8` (`32px`) bordered button (`Control Stroke Slate`, `4.76:1`) with `Copy` → emerald `Check` state swap, never fixed-height `24px`.

### Chips & Status Badges

- **Style:** `6px` radius (`rounded-md` / `rounded`), `1px` semantic border, semantic background tint, `12px` (`text-xs`) medium/semibold text, leading `12px`–`14px` `lucide-react` icon (`shrink-0`), wrapped in `flex flex-wrap gap-1.5`.
- **State:** Routine masked citizen IDs in the audit table render as borderless monospace + `LockKeyhole` icon so bordered colored pills stand out exclusively for actionable defects (`CRITICAL`, `WARNING`, `ยังไม่ระบุหน่วยบริการ`, `Missing in Source`) and the 4 color-coded `Tracking Note` statuses.

### Cards / Containers

- **Corner Style:** `12px` radius (`rounded-xl`).
- **Background:** `Pure Ledger White` (`#ffffff`) over `Cool Slate Paper` (`#f8fafc`).
- **Shadow Strategy:** `1px` `Hairline Slate` border + subtle `--shadow-card`.
- **Internal Padding:** `16px`–`20px` (`p-4` / `p-5`) for workspace panels; `14px`–`16px` (`p-3.5` / `p-4`) for dense KPI cards.

### Inputs / Fields

- **Style:** `Pure Ledger White` surface, `1px` `Control Stroke Slate` (`#64748b`) border, `8px` radius, `min-h-11` (`44px`), `16px` (`text-base`) on mobile stepping to `14px` (`sm:text-sm`) on desktop to prevent iOS Safari auto-zoom.
- **Focus:** `2px` `Clinical Deep Teal` focus ring (`ring-ring`) with `2px` offset (`ring-offset-2`).
- **Error / Disabled:** Validation errors swap border to `colors.critical-border`, bind `aria-invalid="true"` + `aria-describedby` to a sibling `<p role="alert">`; disabled controls drop to `opacity-60` with `cursor-not-allowed`.

### Navigation

- **TopNavShell:** Sticky top bar (`z-30`) carrying the `ThaiPHC Portal` mark + `จ.แพร่ 54 / อ.สอง 5406` geographic scope on the left, a 3-item `Clinical Wash` pill bar (`แดชบอร์ดคุณภาพข้อมูล`, `ตรวจสอบรายชื่อ อสม.`, `ซิงก์ข้อมูล ThaiPHC` — `min-h-11`, `Deep Pine Teal` active fill with `aria-current="page"`) centered on `≥1024px` (full-width Row 2 below `1024px`), and utility controls (`คู่มือใช้งาน`, environment badge for `PRODUCTION`/`STAGING`/`LOCAL`, operator email pill hidden below `640px` to prevent 375px overflow, and guarded `"สลับบัญชี"` `/cdn-cgi/access/logout` link) on the right. Preceded by a keyboard skip-to-content link (`ข้ามไปยังเนื้อหาหลัก`).

### Dual-Mode PDPA Export Selector (Signature Component)

- **Role:** Enforces the PDPA boundary between external `รพ.สต.` handoffs and internal สสอ. audits inside a focus-trapped modal (`DualModeExportModal`).
- **Behavior:** Defaults to `Safe Handoff Export` (teal `2px` border, `Clinical Wash` tint, explicit excluded-PII notice); selecting `Full Audit Export` switches to crimson border/tint, reveals 8-sheet vs 1-sheet layout radios with dynamic selected-card borders, and requires checking an explicit internal-use compliance checkbox before unlocking the crimson download button. Upon completion, `"ปิด"` promotes to primary teal to prevent accidental duplicate audited downloads.

### Slide-Over 6-Section `Volunteer Profile` Drawer (Signature Component)

- **Role:** Inspects all 6 upstream `ThaiPHC` sections, audited `PII_REVEAL`, defect deep-links, and internal `Tracking Note`s without losing audit-table pagination or scroll state.
- **Behavior:** Right-docked drawer (`md:max-w-3xl`, `--shadow-drawer`) with a compact sticky header, inline scroll-and-focus `#pii-reveal-scope-confirm` bar (dismissible first on `Escape`), Allowance & Bank Readiness summary strip, 6 WAI-ARIA tabs with item counts `(N)` and severity badges, `Alt+←`/`Alt+→` sequential stepping, and a stacked `DiscardNoteDialog` (`inert` background) guarding unsaved notes across close and browser Back.

## Do's and Don'ts

### Do:

- **Do** pair every semantic status color with a `lucide-react` icon, Thai operational label, and canonical code or `sr-only` severity text (The Four-Cue Redundancy Rule).
- **Do** keep all Thai UI text at `12px` (`text-xs`) or larger with `≥1.45` line-height and `Fira Code` `tabular-nums` on every number, percentage, timestamp, and identifier.
- **Do** use `min-h-11` (`44px`) and `text-base sm:text-sm` on form inputs and `<select>` controls to protect touch accuracy and block iOS Safari auto-zoom.
- **Do** keep `role="alert"` and `role="status"` live regions strictly scoped to status/error text—place retry or Cloudflare Access re-authentication `<button>` controls as siblings outside the live region.
- **Do** use `useDialogFocusTrap`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, root scroll lock, and return-focus restoration on every modal and drawer.
- **Do** demote `0` defect/failure counts to `Administrative Slate` (`#475569`) on neutral surfaces so non-zero issues draw immediate focus.
- **Do** wrap every CSS transition and loading animation in `motion-reduce:transition-none` / `motion-reduce:animate-none` without a destructive global `0s !important` wildcard kill.

### Don't:

- **Don't** use one-sided accent borders (`border-l-4` / `border-t-4`) on rounded cards, decorative gradients, glassmorphism (`backdrop-blur`), `transition-all`, or emojis as UI icons.
- **Don't** nest block elements (`<div>`, `<p>`) inside `<button>` or `<a>` elements; use `<span>` with `block` or `flex` display instead.
- **Don't** dim small `12px` status text or enabled primary buttons with opacity utilities (`opacity-75`, `opacity-85`) that drop contrast below WCAG 2.1 AA (`4.5:1`).
- **Don't** omit the `PRODUCTION` environment badge in `TopNavShell`—display a quiet neutral `PRODUCTION` badge alongside distinct `STAGING` (amber) and `LOCAL` (cobalt) badges so Go-Live verification in `docs/deployment-runbook.md` remains unambiguous.
- **Don't** expose unmasked `citizen_id` or `bank_account_number` before explicit per-volunteer `PII_REVEAL` confirmation, offer one-click clipboard copy for unmasked PII, persist PII or free-text search `q` or URL filter/record params in URLs or browser storage, or omit `cache: "no-store"` on PII reveal and export requests.
- **Don't** put interactive buttons inside `<p role="status">` or `<div role="alert">`, or let `Escape` close an entire drawer while an inner inline confirmation bar is open.
