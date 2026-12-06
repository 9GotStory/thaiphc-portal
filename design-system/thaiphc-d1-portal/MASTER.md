# Design System Master File — ThaiPHC D1 Portal

> **LOGIC:** When building a specific page, first check `thaiphc-d1-portal/design-system/thaiphc-d1-portal/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

- **Project:** ThaiPHC D1 Portal (`thaiphc-d1-portal`) — Song District (`54 / 5406`) Volunteer Profile Data Quality Audit Web Application
- **Domain Context:** Multi-Operator District Public Health Quality Audit Console — ทีมเจ้าหน้าที่ สสอ. (`District Operator`), จ.แพร่ (`54`) / อ.สอง (`5406`), ~1,571 active Village Health Volunteers (อสม.)
- **Source of Truth:** Derived from `.scratch/thaiphc-d1-portal/spec.md`, [GLOSSARY.md](../../GLOSSARY.md), and ADRs `0001`–`0003`
- **Design Dials (`ui-ux-pro-max`):** Variance `4/10` (Balanced / Modern Swiss Operational) | Density `8/10` (Data-Dense Dashboard, 8–32px rhythm) | Motion `3/10` (Subtle CSS-only transitions, zero GSAP, respects `prefers-reduced-motion`)
- **Stack:** React + Vite + TypeScript + **Tailwind CSS v4 (CSS-first `@theme inline`)** + TanStack Query + **`lucide-react`** SVG icons + Cloudflare Workers (Static Assets) + D1
- **Primary Mode:** Light Mode Primary (high-clarity clinical & operational legibility, WCAG 2.1 AA `≥ 4.5:1` text / `≥ 3:1` non-text boundaries and focus rings)

---

## 1. Visual Direction & Operational Tone

### Aesthetic Principles
- **Calm, Clinical, Scannable:** District public health officers scan hundreds of volunteer records to spot missing migration data and hand off clean action lists to subdistrict health facilities (รพ.สต.). Prioritize **instant scan speed, unambiguous severity hierarchy, and zero accidental PII leakage** over decorative visuals.
- **Visual Family Continuity with Song District Tools:** Shares the Clinical Deep Teal (`#0F766E`) brand anchor and cool-slate canvas (`#F8FAFC`) with `thaiphc-data-connector`, differentiated cleanly as a full-viewport relational audit workspace with persistent top navigation and slide-over 6-section detail drawers.
- **Zero Color-Only Meaning (WCAG 1.4.1):** Every severity, presence state, sync status, and export sensitivity mode MUST combine **four redundant cues**:
  1. Verified semantic surface/border/text token (`≥ 4.5:1`)
  2. Consistent `lucide-react` outline icon (`aria-hidden="true"` beside text)
  3. Standardized English code in monospace (`CRITICAL`, `WARNING`, `MISSING_IN_SOURCE`, `SAFE_EXPORT`, `FULL_EXPORT`, etc.)
  4. Clear Thai operational label
- **Privacy-First Visibility:** `citizen_id` (`1-5406-xxxxx-xx-x`) and `bank_account_number` (`xxx-x-xx123-4`) render masked by default with clear visual lock/eye affordances; unmasked PII and `Full Audit Export` surfaces carry explicit high-visibility sensitivity callouts.

### Domain Language Alignment (`GLOSSARY.md`)
All UI copy pairs concise Thai labels with canonical terms from [GLOSSARY.md](../../GLOSSARY.md):

| Canonical Term (Use) | Thai UI Pairing | Avoid in UI Copy |
|---|---|---|
| `ThaiPHC` | ระบบ ThaiPHC | Source portal, upstream database, MOPH scraper |
| `Geographic Scope (54 / 5406)` | จ.แพร่ (`54`) / อ.สอง (`5406`) | Area filter, region config |
| `Volunteer Profile` | ระเบียนข้อมูล อสม. (6 แท็บ) | OSM detail, volunteer dump, full row |
| `Profile Lookup` | ข้อมูลอ้างอิงพื้นฐาน (11 ชุด) | Dropdown list, master table |
| `District Operator` | เจ้าหน้าที่ สสอ. | Admin user, staff account, viewer |
| `Manual Sync` | ซิงก์ข้อมูลจาก ThaiPHC | Automated sync, bulk import |
| `Sync Mode` | โหมดซิงก์ (`INCREMENTAL` / `SUBDISTRICT_REFRESH` / `FULL_REFRESH`) | Sync type, crawl mode |
| `Sync Queue` | คิวซิงก์รายบุคคล | Job list, task table |
| `Missing in Source` | `MISSING_IN_SOURCE` (ไม่พบในรายการปกติ — คงข้อมูลไว้) | Deleted volunteer, orphaned row |
| `Quality Rule` | เกณฑ์ตรวจคุณภาพข้อมูล | Lint rule, validation error |
| `Quality Defect` | รายการข้อมูลไม่สมบูรณ์ | Bad row, broken record |
| `Tracking Note` | บันทึกติดตามงาน (ภายใน สสอ.) | Comment, remark field |
| `Safe Handoff Export` | ส่งออกสำหรับ รพ.สต. (ซ่อนข้อมูลอ่อนไหว) | Public export, sanitized dump |
| `Full Audit Export` | ส่งออกฉบับเต็ม สสอ. (ไม่ซ่อนข้อมูล — อ่อนไหวสูง) | Raw export, admin dump |

---

## 2. Color System & WCAG 2.1 AA Contrast Matrix

All text pairs exceed `4.5:1`; interactive input/control borders and focus indicators exceed `3:1`.

### 2.1 Base Neutral & Brand Tokens

| Role | Hex | CSS Variable (`:root`) | Tailwind v4 Utility | Verified Contrast | Usage |
|---|---|---|---|---:|---|
| **Canvas Background** | `#F8FAFC` | `--background` | `bg-background` | — | App shell canvas |
| **Primary Text** | `#0F172A` | `--foreground` | `text-foreground` | `17.06:1` on canvas / `17.85:1` on card | Headings, volunteer names, primary KPIs |
| **Card Surface** | `#FFFFFF` | `--card` | `bg-card` | — | KPI cards, tables, drawers, modals |
| **Muted Surface** | `#F1F5F9` | `--muted` | `bg-muted` | — | Table headers, masked pills, read-only fields |
| **Muted Foreground** | `#475569` | `--muted-foreground` | `text-muted-foreground` | `7.58:1` on card / `6.92:1` on muted | Secondary labels, timestamps, helper copy |
| **Subtle Border** | `#E2E8F0` | `--border` | `border-border` | Decorative structural separator | Card outlines, row dividers |
| **Control Input Border** | `#64748B` | `--input` | `border-input` | `4.76:1` on card | Inputs, selects, checkboxes, secondary buttons |
| **Primary Brand (Clinical Teal)** | `#0F766E` | `--primary` | `bg-primary` / `text-primary` | `5.47:1` with `#FFFFFF` | Primary actions (`เริ่มซิงก์`, active nav, links) |
| **Primary Hover** | `#115E59` | `--primary-hover` | `hover:bg-primary-hover` | `7.58:1` with `#FFFFFF` | Hover/active state on primary CTA |
| **Primary Soft Surface** | `#F0FDFA` | `--primary-soft` | `bg-primary-soft` | `7.27:1` with `#115E59` | Active nav pill, selected sync mode card |
| **Focus Ring** | `#0F766E` | `--ring` | `ring-ring` | `5.47:1` on white | `:focus-visible` (`2px` ring, `2px` offset) |
| **Destructive / Critical Action** | `#B91C1C` | `--destructive` | `bg-destructive` | `6.47:1` with `#FFFFFF` | High-risk confirmations (`Full Audit Export`) |

### 2.2 Semantic Quality, Sync & Privacy Status Tokens

| Domain State | Surface (`bg-*`) | Border (`border-*`) | Text & Icon (`text-*`) | Solid Badge (`bg` / `fg`) | Contrast | `lucide-react` Icon |
|---|---|---|---|---|---:|---|
| **`CRITICAL` Defect** | `#FEF2F2` | `#FCA5A5` | `#991B1B` | `#B91C1C` / `#FFFFFF` | `7.60:1` (`6.47:1` solid) | `OctagonAlert` |
| **`WARNING` Defect** | `#FFFBEB` | `#FCD34D` | `#92400E` | `#B45309` / `#FFFFFF` | `6.84:1` (`5.02:1` solid) | `AlertTriangle` |
| **`CLEAN` / `RESOLVED` / `COMPLETED`** | `#ECFDF5` | `#6EE7B7` | `#065F46` | `#047857` / `#FFFFFF` | `7.29:1` (`5.48:1` solid) | `CheckCircle2` |
| **`MISSING_IN_SOURCE`** | `#EEF2FF` | `#C7D2FE` | `#3730A3` | — | `8.88:1` | `UserMinus` |
| **`RUNNING` / Sync Active** | `#EFF6FF` | `#93C5FD` | `#1E40AF` | — | `8.01:1` | `RefreshCw` |
| **`PAUSED` / Lock Warning** | `#FFF7ED` | `#FDBA74` | `#9A3412` | — | `6.88:1` | `PauseCircle` |
| **PII Masked (`SAFE_EXPORT`)** | `#F0FDFA` | `#99F6E4` | `#115E59` | — | `7.27:1` | `ShieldCheck` |
| **PII Revealed (`FULL_EXPORT`)** | `#FEF2F2` | `#FCA5A5` | `#991B1B` | — | `7.60:1` | `Eye` / `ShieldAlert` |
| **`Tracking Note` Present** | `#F8FAFC` | `#CBD5E1` | `#334155` | — | `11.55:1` | `StickyNote` |

---

## 3. Tailwind CSS v4 Token Configuration (`src/index.css`)

Configure all tokens CSS-first using Tailwind CSS v4 `@import "tailwindcss";`, `:root`, and `@theme inline` (never use a Tailwind v3 JS config file).

```css
@import url('https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&family=IBM+Plex+Sans+Thai:wght@300;400;500;600;700&display=swap');
@import "tailwindcss";

:root {
  --background: #f8fafc;
  --foreground: #0f172a;
  --card: #ffffff;
  --card-foreground: #0f172a;
  --muted: #f1f5f9;
  --muted-foreground: #475569;
  --border: #e2e8f0;
  --input: #64748b;
  --primary: #0f766e;
  --primary-hover: #115e59;
  --primary-foreground: #ffffff;
  --primary-soft: #f0fdfa;
  --ring: #0f766e;
  --destructive: #b91c1c;
  --destructive-foreground: #ffffff;

  /* Semantic Status Tokens */
  --critical-bg: #fef2f2;
  --critical-border: #fca5a5;
  --critical-fg: #991b1b;
  --warning-bg: #fffbeb;
  --warning-border: #fcd34d;
  --warning-fg: #92400e;
  --clean-bg: #ecfdf5;
  --clean-border: #6ee7b7;
  --clean-fg: #065f46;
  --missing-bg: #eef2ff;
  --missing-border: #c7d2fe;
  --missing-fg: #3730a3;
  --info-bg: #eff6ff;
  --info-border: #93c5fd;
  --info-fg: #1e40af;

  /* Dense Dashboard Spacing Rhythm (Density 8/10) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --header-height: 120px;
  --sticky-scroll-offset: calc(var(--header-height) + 20px);

  /* Radii & Subtle Elevation */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-drawer: -8px 0 24px rgba(15, 23, 42, 0.12);
}

@theme inline {
  --font-sans: "IBM Plex Sans Thai", system-ui, -apple-system, sans-serif;
  --font-mono: "Fira Code", ui-monospace, SFMono-Regular, monospace;
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-soft: var(--primary-soft);
  --color-ring: var(--ring);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
}

@media (min-width: 1024px) {
  :root {
    --header-height: 64px;
  }
}

html {
  scroll-padding-top: var(--sticky-scroll-offset);
}
```

---

## 4. Typography & Numeric Discipline

- **Primary UI & Thai Font:** `IBM Plex Sans Thai` (weights `400`, `500`, `600`, `700`) — clean geometric readability for dense Thai administrative names, villages, and defect messages without vertical vowel clipping.
- **Identifier & Code Font:** `Fira Code` (`font-mono tabular-nums`) for `citizen_id` (masked or revealed), `bank_account_number`, `osm_code`, `subdistrict_id`, `village_code`, `run_id`, status codes (`CRITICAL`, `WARNING`, `MISSING_IN_SOURCE`), KPI numbers, and percentages.
- **Line Height for Thai Copy:** Never drop below `1.45` on Thai body/table text (`leading-relaxed` on multi-line notes) so upper/lower Thai tone marks (`่ ้ ๊ ๋ ุ ู`) never collide across table rows.

| Role | Classes | Usage |
|---|---|---|
| Page Title | `text-xl font-semibold tracking-tight text-foreground` | Top view heading |
| Section Heading | `text-base font-semibold text-foreground` | Card & drawer section headers |
| KPI Figure | `text-2xl font-bold font-mono tabular-nums text-foreground` | Primary metric count / completion % |
| Table Header | `text-xs font-semibold uppercase tracking-wide text-muted-foreground` | Sticky column headers |
| Table Cell (Thai) | `text-sm leading-snug text-foreground` | Names, subdistricts, missing-field summaries |
| Table Cell (Code/ID) | `text-xs font-mono tabular-nums text-foreground` | `osm_code`, masked `citizen_id`, village no. |
| Status Pill / Chip | `inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap` | Defect badges, missing-field chips |

---

## 5. App Shell, Layout & Responsive Breakpoints

- **Sticky top navigation.** Use one row from `1024px` and a full-width, three-column menu beneath the portal identity on narrower screens. Show the portal title, Geographic Scope, environment badge and authenticated `District Operator` email.
- **Primary navigation links.** Use `/` for the dashboard, `/volunteers` for the volunteer list and `/sync` for `Manual Sync`. Give each link a text label, icon, visible keyboard focus and a target at least `44px` tall. Use `primary-soft` for the menu surface and `primary-hover` with white text and `aria-current="page"` for the current page. Place a skip link before the header and focus the main landmark when switching pages.
- **Session status.** Before authorization, show a centered status card on the soft teal surface. Announce verification with a status region. Announce access denials and connection failures with an alert and offer a retry. Cloudflare Access handles authentication. Show Gate 0 on `Manual Sync` when the authenticated environment enables it.
- **Content Container:** `max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5` — optimized for desktop widescreen auditing (`1280px–1440px`) while degrading gracefully at `768px` (tablet) and `375px` (mobile) via `overflow-x-auto` table wrappers and stacked filter panels.
- **Compact Badge Collections (`html-tailwind` verified):** Always wrap multi-defect chip lists in `flex flex-wrap gap-1.5` with `min-w-0 whitespace-nowrap truncate` on labels and `shrink-0` on icons — never clip chips inside fixed-height `overflow-hidden` rows.

---

## 6. Interaction, Motion & Accessibility Rules

- **Keyboard Focus Visibility (WCAG 2.2 AA):** Every button, filter select, table row trigger, tab, and drawer/modal control MUST show `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`. Apply `scroll-padding-top` so sticky headers never obscure focused elements.
- Opening the six-section `Volunteer Profile` or Export modal moves focus into the dialog and keeps keyboard focus inside until closed. `Escape` closes the dialog. Returning from a `Volunteer Profile` restores focus to its list button or a nearby result. Activating a Quality Defect moves focus to the associated field or explanatory section.
- **React Filter Performance:** Use `useDeferredValue` or 250ms debounce on free-text volunteer search (`q`) so typing never triggers redundant API calls or table jank; derive pure UI counts directly during render without `useEffect`.
- **Subtle CSS-Only Motion (`3/10`):** Use `transition-colors duration-150` on rows/buttons and `transition-transform duration-200` on the slide-over drawer. Wrap all transitions with `motion-reduce:transition-none` (`prefers-reduced-motion: reduce`). Never bundle GSAP.
- **Chart Accessibility:** Every bar chart (Top Missing Fields, Subdistrict Completion) displays direct numeric + percentage labels on each bar and pairs with keyboard-navigable drill-down buttons or sortable table rows — never rely on hover tooltips or bar color alone.

---

## 7. Anti-Patterns to Avoid

- **No Emojis as UI Icons:** Use `lucide-react` SVGs exclusively for navigation, severity badges, lock/eye indicators, and export actions.
- **No Unfiltered 1,571-Row DOM Dumps:** Always paginate server-side (default `25` or `50` rows/page) with explicit filter chips and clear-filters control.
- **No Accidental Unmasked PII:** Never render full `citizen_id` or `bank_account_number` in the list table or open drawer before an explicit per-volunteer `Reveal` action.
- **No Ambiguous "Export" Button:** Never hide `Safe Handoff Export` vs `Full Audit Export` behind a generic single-click download; always show the explicit 2-mode Export modal with clear visual separation of what fields are included/excluded.
- **No Silent Upstream Failure:** Surface per-volunteer sync errors, active sync lock conflicts, and `Missing in Source` counts explicitly with actionable next steps (`Resume`, `Retry Failed`, `Inspect Missing`).
