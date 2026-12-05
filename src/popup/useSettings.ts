import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '@/src/core/settings-schema'
import { loadSettings, subscribeSettings, updateSettings } from '@/src/core/settings-store'

/** 滑桿拖曳時寫入 storage 的最短間隔（ms）。 */
export const SLIDER_THROTTLE_MS = 100

export interface UpdateOptions {
  /** 連續變更（滑桿拖曳）：先寫入第一筆，之後每 100ms 最多寫一次，最後一筆一定寫入。 */
  throttle?: boolean
}

export interface SettingsWriter {
  set(patch: Partial<Settings>, options?: UpdateOptions): void
  /** 立刻寫入尚未送出的變更。 */
  flush(): void
  /** 有尚未送出或寫入中的本地變更；此時外部的 storage 變更不覆蓋畫面。 */
  readonly busy: boolean
  /** 寫入剩下的變更並停止計時。 */
  dispose(): void
}

export interface SettingsWriterOptions {
  write?: (patch: Partial<Settings>) => Promise<Settings>
  /** 所有本地變更都寫入完成時，以寫入後的完整設定呼叫。 */
  onSaved: (settings: Settings) => void
  onError: (error: unknown) => void
  interval?: number
}

/**
 * 依序寫入設定變更。`updateSettings` 是「讀取→合併→寫回」，同時送出兩筆會互相覆蓋，
 * 所以每筆寫入都排在前一筆之後；滑桿拖曳的變更另外節流，避免每個像素都寫一次 storage。
 */
export function createSettingsWriter({
  write = updateSettings,
  onSaved,
  onError,
  interval = SLIDER_THROTTLE_MS,
}: SettingsWriterOptions): SettingsWriter {
  let pending: Partial<Settings> = {}
  let hasPending = false
  let inFlight = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let chain: Promise<unknown> = Promise.resolve()

  function flush(): void {
    if (!hasPending) return
    const patch = pending
    pending = {}
    hasPending = false
    inFlight += 1
    chain = chain.then(
      () =>
        write(patch).then(
          (saved) => {
            inFlight -= 1
            if (!writer.busy) onSaved(saved)
          },
          (error: unknown) => {
            inFlight -= 1
            onError(error)
          },
        ),
      () => undefined,
    )
  }

  function startWindow(): void {
    timer = setTimeout(() => {
      timer = null
      // 這段期間有新的值：寫入並開始下一段節流
      if (hasPending) {
        flush()
        startWindow()
      }
    }, interval)
  }

  const writer: SettingsWriter = {
    set(patch, { throttle = false } = {}) {
      pending = { ...pending, ...patch }
      hasPending = true
      if (!throttle) {
        flush()
        return
      }
      if (timer === null) {
        flush()
        startWindow()
      }
    },
    flush,
    get busy() {
      return hasPending || inFlight > 0
    },
    dispose() {
      if (timer !== null) clearTimeout(timer)
      timer = null
      flush()
    },
  }
  return writer
}

/**
 * Popup 的設定狀態：讀取並訂閱 `chrome.storage.local`，`update` 先更新畫面再寫入。
 * 讀取完成前 `settings` 為 `null`。
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const writerRef = useRef<SettingsWriter | null>(null)

  useEffect(() => {
    let alive = true
    const apply = (next: Settings) => {
      if (alive) setSettings(next)
    }
    const reload = () =>
      loadSettings().then(
        (next) => {
          if (!writer.busy) apply(next)
        },
        (error: unknown) => console.error('[ComicFlow] 讀取設定失敗', error),
      )

    const writer = createSettingsWriter({
      onSaved: apply,
      onError: (error) => {
        console.error('[ComicFlow] 儲存設定失敗', error)
        // 畫面改回實際儲存的值
        if (!writer.busy) void reload()
      },
    })
    writerRef.current = writer

    const unsubscribe = subscribeSettings((next) => {
      if (!writer.busy) apply(next)
    })
    loadSettings().then(
      (next) => {
        if (alive) setSettings((current) => current ?? next)
      },
      (error: unknown) => {
        console.error('[ComicFlow] 讀取設定失敗，改用預設值', error)
        if (alive) setSettings((current) => current ?? DEFAULT_SETTINGS)
      },
    )

    return () => {
      alive = false
      unsubscribe()
      writer.dispose()
      writerRef.current = null
    }
  }, [])

  const update = useCallback((patch: Partial<Settings>, options?: UpdateOptions) => {
    setSettings((current) => (current ? normalizeSettings({ ...current, ...patch }) : current))
    writerRef.current?.set(patch, options)
  }, [])

  return { settings, update }
}
