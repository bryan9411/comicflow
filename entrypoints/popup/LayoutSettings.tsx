import { useId } from 'preact/hooks'
import { PRELOAD_COUNT_RANGE, STRIP_WIDTH_RANGE, type Settings } from '@/src/core/settings-schema'
import type { Direction, ReaderMode } from '@/src/core/types'
import type { UpdateOptions } from '@/src/popup/useSettings'
import { Segmented, type SegmentedOption } from '@/src/ui/components/Segmented'
import { Slider } from '@/src/ui/components/Slider'
import { Toggle } from '@/src/ui/components/Toggle'
import { AutoStories, CropPortrait, ViewDay } from '@/src/ui/icons'

const MODE_OPTIONS: readonly SegmentedOption<ReaderMode>[] = [
  { value: 'strip', label: '條漫模式', icon: ViewDay },
  { value: 'single', label: '單頁模式', icon: CropPortrait },
  { value: 'spread', label: '雙頁並排', icon: AutoStories },
]

const DIRECTION_OPTIONS: readonly SegmentedOption<Direction>[] = [
  { value: 'rtl', label: '日漫右開 (RTL)' },
  { value: 'ltr', label: '左開 (LTR)' },
]

type PreloadValue = `${number}`

/** 節制預載 1～3 張（依 PRELOAD_COUNT_RANGE）；分段只寫數字，說明文字才放得下一行。 */
const PRELOAD_OPTIONS: readonly SegmentedOption<PreloadValue>[] = Array.from(
  { length: PRELOAD_COUNT_RANGE.max - PRELOAD_COUNT_RANGE.min + 1 },
  (_, i) => {
    const count = PRELOAD_COUNT_RANGE.min + i
    return { value: `${count}`, label: `${count}` }
  },
)

const ONLY_SPREAD = '雙頁並排時可用'
const ONLY_STRIP = '條漫模式時可用'

export interface LayoutSettingsProps {
  settings: Settings
  onChange: (patch: Partial<Settings>, options?: UpdateOptions) => void
}

/**
 * 排版設定：模式、翻頁方向、功能開關、條漫閱讀寬度、節制預載張數。
 * 只對某個模式有意義的項目在其他模式下淡化停用（不隱藏），說明改為「哪個模式可用」。
 */
export function LayoutSettings({ settings, onChange }: LayoutSettingsProps) {
  const id = useId()
  const modeTitleId = `${id}-mode`
  const directionTitleId = `${id}-direction`
  const preloadTitleId = `${id}-preload`
  const preloadDescId = `${id}-preload-desc`
  const isStrip = settings.mode === 'strip'
  const isSpread = settings.mode === 'spread'

  return (
    <section class="layout" aria-label="排版設定">
      <div class="layout__field">
        <h2 id={modeTitleId} class="layout__title">
          智慧排版模式
        </h2>
        <Segmented
          ariaLabel="智慧排版模式"
          options={MODE_OPTIONS}
          value={settings.mode}
          onChange={(mode) => onChange({ mode })}
        />
      </div>

      {/* 條漫是由上往下捲動，沒有左右翻頁方向 */}
      <div
        class="layout__row"
        role="group"
        aria-labelledby={directionTitleId}
        aria-disabled={isStrip || undefined}
      >
        <h2 id={directionTitleId} class="layout__title">
          翻頁方向
        </h2>
        <Segmented
          ariaLabel="翻頁方向"
          options={DIRECTION_OPTIONS}
          value={settings.direction}
          width="fit"
          disabled={isStrip}
          onChange={(direction) => onChange({ direction })}
        />
      </div>

      <div class="layout__group">
        <div class="layout__item">
          <Toggle
            variant="plain"
            label="跨頁寬圖自動偵測"
            description={isSpread ? '大跨頁單獨置中不被拆開' : ONLY_SPREAD}
            checked={settings.wideDetect}
            disabled={!isSpread}
            onChange={(wideDetect) => onChange({ wideDetect })}
          />
        </div>
        <div class="layout__item">
          <Toggle
            variant="plain"
            label="雙頁空白頁對齊補償"
            description={isSpread ? '插入空白佔位頁修正封面錯位' : ONLY_SPREAD}
            checked={settings.blankOffset}
            disabled={!isSpread}
            onChange={(blankOffset) => onChange({ blankOffset })}
          />
        </div>
        <div class="layout__item">
          <Toggle
            variant="plain"
            label="統一圖片寬度與無縫拼接"
            description={isStrip ? '修正同話解析度不一跳動' : ONLY_STRIP}
            checked={settings.unifyWidth}
            disabled={!isStrip}
            onChange={(unifyWidth) => onChange({ unifyWidth })}
          />
        </div>
        <div class="layout__item">
          <Toggle
            variant="plain"
            label="護眼深色背景"
            description="關閉後閱讀背景改為白色"
            checked={settings.darkBackground}
            onChange={(darkBackground) => onChange({ darkBackground })}
          />
        </div>
        <div class="layout__item">
          <Slider
            label="置中閱讀寬度"
            value={settings.stripWidth}
            min={STRIP_WIDTH_RANGE.min}
            max={STRIP_WIDTH_RANGE.max}
            step={STRIP_WIDTH_RANGE.step}
            unit="px"
            description={isStrip ? undefined : ONLY_STRIP}
            disabled={!isStrip}
            onChange={(stripWidth, final) => onChange({ stripWidth }, { throttle: !final })}
          />
        </div>
        <div
          class="layout__item layout__row"
          role="group"
          aria-labelledby={preloadTitleId}
          aria-describedby={preloadDescId}
        >
          <span class="cf-toggle__text">
            <span id={preloadTitleId} class="cf-toggle__label">
              節制預載
            </span>
            <span id={preloadDescId} class="cf-toggle__desc">
              僅暫存於記憶體 · 保留原站紀錄
            </span>
          </span>
          <Segmented
            ariaLabel="節制預載張數"
            options={PRELOAD_OPTIONS}
            value={`${settings.preloadCount}`}
            width="fit"
            onChange={(count) => onChange({ preloadCount: Number(count) })}
          />
        </div>
      </div>
    </section>
  )
}
