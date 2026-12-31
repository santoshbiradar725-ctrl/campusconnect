---
name: "CampusConnect Design System"
description: "A crisp, trustworthy blue, white, and light-grey SaaS design system for CampusConnect, built for effortless role switching and high-clarity campus event management."
---

## Overview

CampusConnect is a modern college event management platform designed with the clarity of a production SaaS workspace and the welcoming energy of campus life. It uses a disciplined light-mode palette of authoritative royal blue, pure white card surfaces, and cool light-grey structural backgrounds so students, organizers, and administrators can scan event availability, registration counts, and participation tables without visual friction.

## Colors

The color system pairs a deep, high-contrast academic blue (`primary`) with clean white cards (`surface-container-lowest`) and subtle cool-grey canvas layers (`surface`, `surface-container-low`). Semantic status tokens (`success`, `warning`, `error`) are reserved strictly for event availability, capacity alerts, and destructive actions.

- **Primary & Primary Container:** Drives primary calls to action (`+ Create New Event`, `Publish Event`, `Register`), active sidebar states, and the top-right role-switcher highlight.
- **Surfaces & Neutrals:** Pure white (`#FFFFFF`) elevated cards sit over a crisp cool-grey canvas (`#F5F7FB` / `#FAF8FF`) with subtle hairline borders (`outline-variant`) for clean separation.
- **Status Tokens:** Communicate open spots (`success`), filling-fast / waitlist (`warning`), and full/closed or delete actions (`error`).

```yaml
colors:
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  primary-soft: "#EFF4FF"
  on-primary-soft: "#002682"
  light:
    primary: "#0037B0"
    on-primary: "#FFFFFF"
    primary-container: "#1D4ED8"
    on-primary-container: "#FFFFFF"
    secondary: "#4D5B94"
    on-secondary: "#FFFFFF"
    secondary-container: "#DCE1FF"
    on-secondary-container: "#1D2C63"
    tertiary: "#7F2500"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FFDBCF"
    on-tertiary-container: "#5C1900"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F5F7FB"
    on-background: "#1A1B23"
    surface: "#F5F7FB"
    surface-dim: "#D9D9E5"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F0F2F8"
    surface-container: "#E8ECF5"
    surface-container-high: "#E2E6F0"
    surface-container-highest: "#D8DDE9"
    on-surface: "#1A1B23"
    surface-variant: "#E0E4F0"
    on-surface-variant: "#434655"
    outline: "#747686"
    outline-variant: "#D0D5E2"
    inverse-surface: "#2E3039"
    inverse-on-surface: "#F0F0FB"
    inverse-primary: "#B7C4FF"
  dark:
    primary: "#B7C4FF"
    on-primary: "#002682"
    primary-container: "#1D4ED8"
    on-primary-container: "#CAD3FF"
    secondary: "#B7C4FF"
    on-secondary: "#1D2C63"
    secondary-container: "#35437B"
    on-secondary-container: "#DCE1FF"
    tertiary: "#FFB59C"
    on-tertiary: "#5C1900"
    tertiary-container: "#A73400"
    on-tertiary-container: "#FFC9B7"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#11131B"
    on-background: "#E2E1ED"
    surface: "#11131B"
    surface-dim: "#11131B"
    surface-bright: "#373942"
    surface-container-lowest: "#0C0E16"
    surface-container-low: "#1A1B23"
    surface-container: "#1E1F27"
    surface-container-high: "#282932"
    surface-container-highest: "#33343D"
    on-surface: "#E2E1ED"
    surface-variant: "#434655"
    on-surface-variant: "#C4C5D7"
    outline: "#8E90A0"
    outline-variant: "#434655"
    inverse-surface: "#E2E1ED"
    inverse-on-surface: "#2E3039"
    inverse-primary: "#2151DA"
```

## Typography

CampusConnect pairs **Mulish** for geometric, approachable headlines and KPI figures with **Instrument Sans** for crisp, legible UI labels, event descriptions, and dense participation tables. **Spline Sans Mono** is used for student IDs, registration codes, and tabular counters.

```yaml
typography:
  display-lg:
    fontFamily: "Mulish"
    fontSize: 36px
    fontWeight: 800
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Mulish"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Mulish"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a persistent left sidebar (`256px` on desktop, collapsible drawer on tablet/mobile) paired with a sticky top navigation bar (`64px`) and a fluid main content area capped at `1320px` max-width. Spacing follows a strict `4px` / `8px` grid so KPI cards, filter bars, event card grids, and participation tables align cleanly across all three role views.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on tonal contrast between the cool-grey page background (`surface`) and crisp white cards (`surface-container-lowest`), reinforced by subtle `1px` hairline borders (`outline-variant`) and soft ambient shadows on interactive cards and modals. Avoid heavy drop shadows or glassmorphic blur effects.

## Shapes

Cards, modals, and form containers use friendly, structured `12px` (`md`) to `16px` (`lg`) corners, while buttons, inputs, and sidebar navigation items use `8px` (`DEFAULT`) and status badges use `full` pill radii.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and purposeful—hover states and role-switch updates respond within `150ms` using `ease-out`, while modals and drawers enter smoothly over `220ms` without layout-thrashing animations.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Clear, helpful, and campus-centric—concise action labels (`+ Create New Event`, `Publish Event`, `View Participants`, `Export CSV`) rather than generic filler.
- **Capitalisation:** Title Case for navigation items, role names, and primary action buttons; sentence case for event descriptions and empty-state guidance.
- **Formatting:** Dates use `MMM D, YYYY` (e.g., `Jan 18, 2027`), times use `h:mm AM/PM`, and registration counts always show exact figures with `tabular-nums` (e.g., `142 / 200 registered`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
