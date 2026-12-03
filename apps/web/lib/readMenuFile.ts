/** Reads a menu image or PDF inside the browser (Tesseract). The file is not sent anywhere to be read. */
import type { Scheduler } from 'tesseract.js'
import type { ReadDay } from './dayMenus'
import { parseMenuText } from './ocrMenu'

// Sizes and worker count measured on real plans: 810px is as accurate as full size and about twice as fast.
const PHOTO_WIDTH = 810
const DOCUMENT_WIDTH = 1600
const LOW_CONFIDENCE = 80

let pool: Promise<Scheduler> | null = null

/** Starts the readers once and reuses them. Call early so the first upload does not wait. */
export function warmReader(): Promise<Scheduler> {
  pool ??= (async () => {
    const { createScheduler, createWorker } = await import('tesseract.js')
    const scheduler = createScheduler()
    const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))
    await Promise.all(Array.from({ length: count }, async () => scheduler.addWorker(await createWorker('fra'))))
    return scheduler
  })().catch(error => {
    pool = null
    throw error
  })
  return pool
}

function draw(source: CanvasImageSource, width: number, height: number, maxWidth: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(width, maxWidth)
  canvas.height = Math.round((height * canvas.width) / width)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** White lettering on a photo reads badly as is: turn it black on white. Returns null for ordinary documents. */
function liftWhiteText(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const px = image.data
  let bright = 0
  for (let i = 0; i < px.length; i += 4) {
    const white = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] > 190
    if (white) bright++
    px[i] = px[i + 1] = px[i + 2] = white ? 0 : 255
  }
  if (bright > px.length / 8) return null
  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = canvas.height
  out.getContext('2d')!.putImageData(image, 0, 0)
  return out
}

async function readPicture(source: CanvasImageSource, width: number, height: number): Promise<ReadDay[]> {
  const reader = await warmReader()
  const read = async (canvas: HTMLCanvasElement) => {
    const { data } = await reader.addJob('recognize', canvas)
    const days = parseMenuText(data.text, true)
    if (data.confidence < LOW_CONFIDENCE) days.forEach(d => d.unclear.push('the picture was hard to read'))
    return days
  }
  const lifted = liftWhiteText(draw(source, width, height, PHOTO_WIDTH))
  const days = lifted ? await read(lifted) : []
  return days.length ? days : read(draw(source, width, height, DOCUMENT_WIDTH))
}

async function readPdf(file: File): Promise<ReadDay[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`
  const task = pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false })
  try {
    const doc = await task.promise
    const pages = await Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await doc.getPage(i + 1)
        // A typed PDF carries its text, which is instant and exact.
        const { items } = await page.getTextContent()
        const typed = parseMenuText(items.map(t => ('str' in t ? t.str + (t.hasEOL ? '\n' : '') : '')).join(''))
        if (typed.length) return typed
        const viewport = page.getViewport({ scale: DOCUMENT_WIDTH / page.getViewport({ scale: 1 }).width })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise
        return readPicture(canvas, canvas.width, canvas.height)
      }),
    )
    return pages.flat()
  } finally {
    await task.destroy()
  }
}

export async function readMenuFile(file: File): Promise<ReadDay[]> {
  let days: ReadDay[]
  if (file.type === 'application/pdf') days = await readPdf(file)
  else {
    const bitmap = await createImageBitmap(file)
    days = await readPicture(bitmap, bitmap.width, bitmap.height)
    bitmap.close()
  }
  if (!days.length) throw new Error('No "Snack :" or "Meal :" lines found in this file.')
  return days
}
