import { describe, expect, it, vi } from 'vitest'
import { createPreloadQueue, type PreloadQueueOptions } from '@/src/preload/image-queue'

/** 假的圖片：記錄 src 的歷程，由測試決定何時解碼完成或失敗。 */
class FakeImage {
  decoding = ''
  naturalWidth = 0
  naturalHeight = 0
  srcHistory: string[] = []
  private settle: { resolve: () => void; reject: (e: Error) => void } | null = null
  private current = ''

  get src(): string {
    return this.current
  }
  set src(value: string) {
    this.current = value
    this.srcHistory.push(value)
  }

  decode(): Promise<void> {
    return new Promise((resolve, reject) => (this.settle = { resolve, reject }))
  }

  load(width = 800, height = 1200): Promise<void> {
    this.naturalWidth = width
    this.naturalHeight = height
    this.settle?.resolve()
    return flush()
  }

  fail(): Promise<void> {
    this.settle?.reject(new Error('fail'))
    return flush()
  }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function setup(options: Partial<PreloadQueueOptions> = {}) {
  const images: FakeImage[] = []
  const onLoad = vi.fn()
  const queue = createPreloadQueue({
    max: 2,
    onLoad,
    createImage: () => {
      const img = new FakeImage()
      images.push(img)
      return img as unknown as HTMLImageElement
    },
    ...options,
  })
  /** 目前指向某網址的圖片（最後建立的那一張）。 */
  const imageFor = (src: string) => images.findLast((img) => img.srcHistory[0] === src)!
  return { queue, images, onLoad, imageFor }
}

describe('createPreloadQueue', () => {
  it('只預載視窗前 max 張，同時請求數不超過 max', () => {
    const { queue, images } = setup({ max: 2 })
    queue.setWindow(['a', 'b', 'c', 'd'])
    expect(images.map((img) => img.src)).toEqual(['a', 'b'])
    expect(images.every((img) => img.decoding === 'async')).toBe(true)
    expect(queue.pending).toBe(2)
  })

  it('視窗移動時取消已不需要的進行中請求，保留仍在視窗內的', () => {
    const { queue, images, imageFor } = setup({ max: 2 })
    queue.setWindow(['a', 'b'])
    queue.setWindow(['b', 'c'])
    expect(imageFor('a').src).toBe('') // 取消
    expect(imageFor('b').srcHistory).toEqual(['b']) // 沿用，不重新請求
    expect(images).toHaveLength(3)
    expect(queue.pending).toBe(2)
  })

  it('完成後回報自然尺寸，保留到移出視窗才釋放（不改 src）', async () => {
    const { queue, onLoad, imageFor, images } = setup({ max: 2 })
    queue.setWindow(['a', 'b'])
    await imageFor('a').load(1600, 1200)
    expect(onLoad).toHaveBeenCalledWith('a', { width: 1600, height: 1200 })
    expect(queue.pending).toBe(1)

    // 仍在視窗內：不重新建立
    queue.setWindow(['a', 'b'])
    expect(images).toHaveLength(2)

    // 移出視窗：釋放參考但不清空 src（已完成，沒有請求可取消）
    queue.setWindow(['b', 'c'])
    expect(imageFor('a').srcHistory).toEqual(['a'])
    // 再次回到視窗時重新建立（由瀏覽器快取供應）
    queue.setWindow(['a', 'b'])
    expect(images.filter((img) => img.srcHistory[0] === 'a')).toHaveLength(2)
  })

  it('取消後才完成的請求不回報尺寸', async () => {
    const { queue, onLoad, imageFor } = setup({ max: 1 })
    queue.setWindow(['a'])
    const a = imageFor('a')
    queue.setWindow(['b'])
    await a.load()
    expect(onLoad).not.toHaveBeenCalled()
  })

  it('失敗算完成，不回報尺寸也不重試', async () => {
    const { queue, onLoad, imageFor, images } = setup({ max: 1 })
    queue.setWindow(['a'])
    await imageFor('a').fail()
    expect(onLoad).not.toHaveBeenCalled()
    expect(queue.pending).toBe(0)
    queue.setWindow(['a'])
    expect(images).toHaveLength(1)
  })

  it('setMax 依目前視窗增減預載', () => {
    const { queue, imageFor, images } = setup({ max: 1 })
    queue.setWindow(['a', 'b', 'c'])
    expect(images.map((img) => img.src)).toEqual(['a'])

    queue.setMax(3)
    expect(images.map((img) => img.src)).toEqual(['a', 'b', 'c'])
    expect(queue.pending).toBe(3)

    queue.setMax(1)
    expect(imageFor('b').src).toBe('')
    expect(imageFor('c').src).toBe('')
    expect(imageFor('a').src).toBe('a')
    expect(queue.pending).toBe(1)
  })

  it('忽略空網址與重複網址', () => {
    const { queue, images } = setup({ max: 3 })
    queue.setWindow(['', 'a', 'a', 'b'])
    expect(images.map((img) => img.src)).toEqual(['a', 'b'])
  })

  it('destroy 取消所有進行中的請求', async () => {
    const { queue, imageFor, onLoad } = setup({ max: 2 })
    queue.setWindow(['a', 'b'])
    const a = imageFor('a')
    queue.destroy()
    expect(a.src).toBe('')
    expect(imageFor('b').src).toBe('')
    expect(queue.pending).toBe(0)
    await a.load()
    expect(onLoad).not.toHaveBeenCalled()
  })
})
