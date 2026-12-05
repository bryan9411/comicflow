import { useRef } from 'preact/hooks'
import type { Icon } from '../icons'
import '../tokens.css'
import './components.css'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: Icon
}

export interface SegmentedProps<T extends string> {
  /** 分段群組的可讀名稱，例如「排版模式」。 */
  ariaLabel: string
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  /** `fill`：各段等寬撐滿整列（預設）；`fit`：依內容寬度。 */
  width?: 'fill' | 'fit'
}

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown'])
const PREV_KEYS = new Set(['ArrowLeft', 'ArrowUp'])

/**
 * 分段切換（role="radiogroup"）。只有選中項可 Tab 聚焦（roving tabindex），
 * 方向鍵／Home／End 移動並直接選取。
 */
export function Segmented<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  disabled = false,
  width = 'fill',
}: SegmentedProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null)
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  function select(index: number) {
    const option = options[index]
    if (!option) return
    if (option.value !== value) onChange(option.value)
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[index]?.focus()
  }

  function onKeyDown(e: KeyboardEvent) {
    const last = options.length - 1
    let next: number
    if (NEXT_KEYS.has(e.key)) next = selectedIndex >= last ? 0 : selectedIndex + 1
    else if (PREV_KEYS.has(e.key)) next = selectedIndex <= 0 ? last : selectedIndex - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    else return
    e.preventDefault()
    select(next)
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      class={`cf-segmented cf-segmented--${width}`}
      style={width === 'fill' ? { '--cf-segments': options.length } : undefined}
      onKeyDown={disabled ? undefined : onKeyDown}
    >
      {options.map((option, index) => {
        const selected = index === selectedIndex
        const OptionIcon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            class="cf-segmented__item"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => select(index)}
          >
            {OptionIcon && <OptionIcon size={16} />}
            <span>{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
