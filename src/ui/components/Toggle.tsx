import { useId } from 'preact/hooks'
import '../tokens.css'
import './components.css'

export interface ToggleProps {
  /** 開關標題，同時作為開關的可讀名稱。 */
  label: string
  /** 標題下方的說明文字（toggle-description 樣式）。 */
  description?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** `card`：帶容器底色與邊框的整列（預設）；`plain`：無容器，用於標題列等處。 */
  variant?: 'card' | 'plain'
}

/**
 * 全圓角開關。整列都是 <label>，點標題或說明也會切換；
 * 開關本身是 role="switch" 的 <button>，Space／Enter 由瀏覽器原生觸發 click。
 */
export function Toggle({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  variant = 'card',
}: ToggleProps) {
  const id = useId()
  const labelId = `${id}-label`
  const descId = `${id}-desc`

  return (
    <label class={`cf-toggle cf-toggle--${variant}`} data-disabled={disabled ? '' : undefined}>
      <span class="cf-toggle__text">
        <span id={labelId} class="cf-toggle__label">
          {label}
        </span>
        {description && (
          <span id={descId} class="cf-toggle__desc">
            {description}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        class="cf-switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span class="cf-switch__thumb" aria-hidden="true" />
      </button>
    </label>
  )
}
