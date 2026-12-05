import { describe, expect, it } from 'vitest'
import { extractNewImgs, unpackPacker } from '@/src/adapters/packer'
import barHtml from '../fixtures/manhuaren/chapter-bar.html?raw'
import latestHtml from '../fixtures/manhuaren/chapter-latest.html?raw'
import pagedHtml from '../fixtures/manhuaren/chapter-paged.html?raw'

const HEAD = 'eval(function(p,a,c,k,e,d){e=function(c){return c};return p}'

/** 檔名（不含副檔名與查詢字串），例如 `1_3576`。 */
function fileName(url: string): string {
  return new URL(url).pathname
    .split('/')
    .pop()!
    .replace(/\.\w+$/, '')
}

describe('unpackPacker', () => {
  it('以字典替換 token，不執行程式碼', () => {
    const source = `${HEAD}('0 1=2;',3,3,'var|x|5'.split('|'),0,{}))`
    expect(unpackPacker(source)).toBe('var x=5;')
  })

  it('字典留空的 token 保留原樣、處理跳脫的引號', () => {
    const source = `${HEAD}('0 1=\\'2\\';',3,3,'var||ok'.split('|'),0,{}))`
    expect(unpackPacker(source)).toBe("var 1='ok';")
  })

  it('進位 62 的兩位數 token（36 以上用大寫字母）', () => {
    const words = Array.from({ length: 64 }, (_, i) => `w${i}`)
    const source = `${HEAD}('Z 10 11',62,64,'${words.join('|')}'.split('|'),0,{}))`
    expect(unpackPacker(source)).toBe('w61 w62 w63')
  })

  it('沒有打包腳本時回傳 null', () => {
    expect(unpackPacker('<script>var newImgs = []</script>')).toBeNull()
    expect(unpackPacker(`${HEAD}(p)`)).toBeNull()
  })
})

describe('extractNewImgs', () => {
  it('取出單引號與雙引號的網址', () => {
    expect(extractNewImgs(`var newImgs = ['https://a/1.jpg',"https://a/2.jpg"];`)).toEqual([
      'https://a/1.jpg',
      'https://a/2.jpg',
    ])
  })

  it('沒有 newImgs 時回傳空陣列', () => {
    expect(extractNewImgs('var imgs = ["https://a/1.jpg"]')).toEqual([])
  })
})

describe('漫畫人樣本', () => {
  it.each([
    ['chapter-paged（逐頁）', pagedHtml, 52],
    ['chapter-bar（條漫）', barHtml, 180],
    ['chapter-latest（最新一話）', latestHtml, 22],
  ])('%s 解出 %i 頁', (_, html, count) => {
    const code = unpackPacker(html)
    expect(code).not.toBeNull()
    const urls = extractNewImgs(code!)
    expect(urls).toHaveLength(count)

    // 依頁碼排列、不重複：檔名為 `{頁碼}_{亂數}`。
    const names = urls.map(fileName)
    expect(new Set(names).size).toBe(count)
    expect(names.map((name) => Number(name.split('_')[0]))).toEqual(
      Array.from({ length: count }, (_, i) => i + 1),
    )
    for (const url of urls) {
      expect(url).toMatch(/^https:\/\/[\w.-]+\.cdndm5\.com\/.+\.(jpg|png|webp)\?cid=\d+&key=\w+/)
    }
  })
})
