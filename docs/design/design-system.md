---
name: "漫畫純淨閱讀器 — Design System"
description: "專為桌面端 Chrome 線上漫畫純淨閱讀擴充套件打造的深色護眼與極簡懸浮控制設計系統。"
---

## Overview

本設計系統為 Chrome 線上漫畫純淨閱讀擴充套件（Manifest V3）打造，核心目標是讓閱讀畫面 100% 退居幕後、將視覺焦點完全留給黑白漫畫分鏡，同時為右上角 Popup 設定面板與底部半透明 HUD 提供清晰、克制且即時回饋的桌面工具介面。整體風格採用 **Soft Translucent + Technical Dark**，以護眼深墨背景 `#121215` 為畫布基底，搭配緋紅（Clover Crimson）與琥珀金（Grimoire Amber）作為狀態與模式切換焦點色。

## Colors

以深墨 `#121215` 作為沉浸閱讀背景，降低長時間閱讀高對比黑白漫畫時的視覺疲勞；介面層級透過深灰容器階梯區分，並以緋紅為主色、琥珀金為預載與跨頁偵測輔助提示色。

```yaml
colors:
  accent: "#F59E0B"
  success: "#10B981"
  light:
    primary: "#B80035"
    on-primary: "#FFFFFF"
    primary-container: "#E11D48"
    on-primary-container: "#FFFAF9"
    secondary: "#855300"
    on-secondary: "#FFFFFF"
    secondary-container: "#FEA619"
    on-secondary-container: "#684000"
    background: "#FCF8FC"
    on-background: "#1B1B1E"
    surface: "#FCF8FC"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F6F2F7"
    surface-container: "#F0EDF1"
    surface-container-high: "#EAE7EB"
    on-surface: "#1B1B1E"
    on-surface-variant: "#5C3F40"
    outline: "#906F70"
    outline-variant: "#E5BDBE"
  dark:
    primary: "#FFB3B6"
    on-primary: "#68001A"
    primary-container: "#E11D48"
    on-primary-container: "#FFFAF9"
    secondary: "#FFB95F"
    on-secondary: "#472A00"
    secondary-container: "#EE9800"
    on-secondary-container: "#5B3800"
    tertiary: "#74D8BD"
    on-tertiary: "#00382D"
    background: "#121215"
    on-background: "#E4E1E6"
    surface: "#121215"
    surface-container-lowest: "#0E0E11"
    surface-container-low: "#1B1B1E"
    surface-container: "#1F1F24"
    surface-container-high: "#2A2A32"
    surface-container-highest: "#35343C"
    on-surface: "#E4E1E6"
    on-surface-variant: "#C8C5CA"
    outline: "#929094"
    outline-variant: "#35343C"
```

## Typography

介面文字與標題使用 `Noto Sans TC` 確保繁體中文在 Chrome Popup 小尺寸視窗內具備清晰筆畫與易讀性；章節編號、頁數進度（`tabular-nums`）與鍵盤快捷鍵提示統一使用 `JetBrains Mono`。

```yaml
typography:
  headline-lg:
    fontFamily: "Noto Sans TC"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Noto Sans TC"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Noto Sans TC"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Noto Sans TC"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Noto Sans TC"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Noto Sans TC"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Noto Sans TC"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

桌面端 Chrome 瀏覽器模擬視窗採用全幅沉浸畫布搭配固定寬度（`340px`）的右上角 Popup 浮層與置中底部 HUD 膠囊。所有間距嚴格遵循 `4px` / `8px` 倍數階梯，Popup 內部採緊湊但呼吸感充足的 `12px`–`16px` 內距。

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

閱讀器畫布保持零陰影純平深色層級；Chrome Popup 設定面板與底部半透明 HUD 採用微弱半透明毛玻璃（`backdrop-blur-md`）搭配 1px 低對比邊框（`outline-variant`）與柔和環境陰影，使控制項浮於漫畫頁之上卻不壓迫畫面。

## Shapes

控制面板與分段切換器採用柔和圓角設計：Popup 外框使用 `12px` 圓角，內部按鈕與模式分段卡使用 `8px` 圓角，開關與底部 HUD 狀態膠囊使用 `9999px` 全圓角。

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

所有互動回饋（模式切換、開關撥動、HUD 淡入淡出）皆保持俐落迅速；底部 HUD 滑鼠移開後自動淡出（`opacity` 過渡），絕不對幾何尺寸進行動畫。

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  hud-fade:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

全介面採用簡潔直覺的繁體中文，語氣精準、零廢話。所有開關與模式名稱直接對應實際閱讀行為（例如：「條漫模式」、「單頁模式」、「雙頁並排」、「日漫右開 (RTL)」、「跨頁寬圖自動偵測」），頁數與章節數字一律使用等寬字體與 `tabular-nums`。

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Slider** → `@components/slider.html` — `slider-continuous`, `slider-discrete`, `slider-range`
- **Toggle** → `@components/toggle.html` — `toggle-standard`, `toggle-label`, `toggle-description`
