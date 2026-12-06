// 由 assets/icon.svg 產生 public/icon/{16,32,48,128}.png；WXT 會自動帶入 manifest 的 icons。
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = fileURLToPath(new URL('..', import.meta.url))
const svg = await readFile(`${root}assets/icon.svg`)
const outDir = `${root}public/icon`
const sizes = [16, 32, 48, 128]

await mkdir(outDir, { recursive: true })
for (const size of sizes) {
  // 以 8 倍密度光柵化再縮小，邊緣較乾淨。
  await sharp(svg, { density: 72 * 8 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(`${outDir}/${size}.png`)
  console.log(`public/icon/${size}.png`)
}
