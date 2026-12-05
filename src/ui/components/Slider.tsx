import { useId } from 'preact/hooks'
import '../tokens.css'
import './components.css'

export interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  /** 數值後的單位，例如 `px`。 */
  unit?: string
  /** 標題下方的說明文字。 */
  description?: string
  /**
   * 拖曳中以 `final: false` 連續呼叫；放開滑鼠或按鍵調整完成時以 `final: true` 呼叫，
   * 呼叫端可據此節流拖曳中的寫入、並在完成時立刻寫入最後的值。
   */
  onChange: (value: number, final: boolean) => void
  disabled?: boolean
}

/**
 * 原生 `<input type="range">` 加樣式：軌道已填滿段為緋紅、圓形把手；
 * 右上以等寬數字顯示目前值。鍵盤操作沿用瀏覽器原生行為。
 */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  description,
  onChange,
  disabled = false,
}: SliderProps) {
  const id = useId()
  const descId = `${id}-desc`
  const fraction = max > min ? (value - min) / (max - min) : 0
  const read = (e: Event) => Number((e.currentTarget as HTMLInputElement).value)

  return (
    <div class="cf-slider" data-disabled={disabled ? '' : undefined}>
      <div class="cf-slider__head">
        <label for={id} class="cf-slider__label">
          {label}
        </label>
        <output for={id} class="cf-slider__value cf-text-mono-sm">
          {value}
          {unit}
        </output>
      </div>
      <input
        id={id}
        type="range"
        class="cf-slider__input"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={`${value}${unit}`}
        aria-describedby={description ? descId : undefined}
        style={{ '--cf-slider-fraction': fraction }}
        onInput={(e) => onChange(read(e), false)}
        onChange={(e) => onChange(read(e), true)}
      />
      {description && (
        <span id={descId} class="cf-slider__desc">
          {description}
        </span>
      )}
    </div>
  )
}
