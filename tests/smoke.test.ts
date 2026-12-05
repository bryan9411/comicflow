import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

describe('測試環境', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('可以寫入並讀出 storage.local', async () => {
    await fakeBrowser.storage.local.set({ smoke: 'ok' })
    const result = await fakeBrowser.storage.local.get('smoke')
    expect(result).toEqual({ smoke: 'ok' })
  })
})
