/**
 * 解開 Dean Edwards packer 打包的腳本：
 * `eval(function(p,a,c,k,e,d){…}('…',a,c,'…'.split('|'),0,{}))`。
 *
 * 只做字串替換，**不執行** `eval`／`new Function`（見 docs/design/001 第 2 節）。
 */

/** 打包腳本的呼叫參數：程式碼、進位、字數、字典。 */
const PACKER_ARGS =
  /}\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\(\s*'\|'\s*\)/

/** 打包腳本的開頭，用來從多段腳本中挑出要解的那一段。 */
export const PACKER_SIGNATURE = 'eval(function(p,a,c,k,e,d)'

function unescapeJsString(s: string): string {
  return s.replace(/\\(.)/g, '$1')
}

/** 與打包腳本中的 `e(c)` 相同：以 radix 進位編碼，36 以上用 `String.fromCharCode(c + 29)`。 */
function encodeToken(c: number, radix: number): string {
  const head = c < radix ? '' : encodeToken(Math.floor(c / radix), radix)
  const rest = c % radix
  return head + (rest > 35 ? String.fromCharCode(rest + 29) : rest.toString(36))
}

/** 解出打包前的程式碼；`source` 中找不到打包腳本時回傳 `null`。 */
export function unpackPacker(source: string): string | null {
  const start = source.indexOf(PACKER_SIGNATURE)
  if (start === -1) return null
  const match = PACKER_ARGS.exec(source.slice(start))
  if (!match) return null
  const [, rawPayload = '', radixText = '0', countText = '0', rawWords = ''] = match
  const radix = Number(radixText)
  const count = Number(countText)
  if (radix < 2 || radix > 62) return null

  const words = unescapeJsString(rawWords).split('|')
  const dict = new Map<string, string>()
  for (let c = 0; c < count; c++) {
    const token = encodeToken(c, radix)
    dict.set(token, words[c] || token)
  }
  return unescapeJsString(rawPayload).replace(/\b\w+\b/g, (token) => dict.get(token) ?? token)
}

/** 從解開後的程式碼取出 `var newImgs = [...]` 的網址清單；找不到時回傳空陣列。 */
export function extractNewImgs(code: string): string[] {
  const array = /\bnewImgs\s*=\s*\[([^\]]*)\]/.exec(code)?.[1]
  if (array === undefined) return []
  return Array.from(array.matchAll(/'([^']*)'|"([^"]*)"/g), (m) => m[1] ?? m[2] ?? '').filter(
    Boolean,
  )
}
