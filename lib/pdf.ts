// Tiny dependency-free PDF writer: A4 pages, Helvetica / Helvetica-Bold text,
// lines and filled boxes. Enough for a clean one-to-two page quotation.

type Op = string
const W = 595.28, H = 841.89

// Helvetica widths (per 1000 em) for the characters a quotation mostly uses.
const WIDTHS: Record<string, number> = {
  ' ': 278, ',': 278, '.': 278, '-': 333, '/': 278, ':': 278, '(': 333, ')': 333, '#': 556, '&': 667, "'": 191, '@': 1015,
  R: 722, M: 833, A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556,
  N: 722, O: 778, P: 667, Q: 778, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  i: 222, l: 222, j: 222, f: 278, t: 278, r: 333, m: 833, w: 722, s: 500, c: 500, k: 500, v: 500, x: 500, y: 500, z: 500,
}
export const textWidth = (s: string, size: number, bold = false) =>
  [...s].reduce((w, ch) => w + (WIDTHS[ch] ?? 556), 0) * size / 1000 * (bold ? 1.06 : 1)

// PDF strings: escape \ ( ) and drop characters outside Latin-1.
const pdfStr = (s: string) =>
  '(' + s.replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/×/g, 'x').replace(/²/g, '2')
    .replace(/[^\x20-\xFF]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')'

export class Pdf {
  private pages: Op[][] = [[]]
  private get ops() { return this.pages[this.pages.length - 1] }
  readonly width = W
  readonly height = H

  newPage() { this.pages.push([]) }

  // y is measured from the TOP of the page (friendlier for layout).
  text(s: string, x: number, y: number, o: { size?: number; bold?: boolean; align?: 'left' | 'right' | 'center'; color?: [number, number, number] } = {}) {
    const size = o.size ?? 10
    const w = textWidth(s, size, o.bold)
    const tx = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x
    const [r, g, b] = o.color ?? [0.13, 0.13, 0.13]
    this.ops.push(`BT ${r} ${g} ${b} rg /${o.bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(2)} ${(H - y).toFixed(2)} Td ${pdfStr(s)} Tj ET`)
  }

  // Wrap text to a width; returns the lines (draws nothing).
  wrap(s: string, width: number, size = 10, bold = false): string[] {
    const out: string[] = []
    for (const para of s.split(/\r?\n/)) {
      let line = ''
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word
        if (textWidth(next, size, bold) > width && line) { out.push(line); line = word } else line = next
      }
      out.push(line)
    }
    return out
  }

  line(x1: number, y1: number, x2: number, y2: number, o: { width?: number; gray?: number } = {}) {
    const g = o.gray ?? 0.85
    this.ops.push(`${g} ${g} ${g} RG ${o.width ?? 0.7} w ${x1.toFixed(2)} ${(H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(H - y2).toFixed(2)} l S`)
  }

  box(x: number, y: number, w: number, h: number, rgb: [number, number, number]) {
    this.ops.push(`${rgb.join(' ')} rg ${x.toFixed(2)} ${(H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`)
  }

  bytes(): Buffer {
    const objs: string[] = []
    const add = (s: string) => { objs.push(s); return objs.length }
    const catalog = add('') // filled later
    const pagesId = add('')
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    const kids: number[] = []
    for (const ops of this.pages) {
      const content = ops.join('\n')
      const c = add(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`)
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${c} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> >>`))
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
    let out = '%PDF-1.4\n'
    const offsets: number[] = []
    objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
    const xref = Buffer.byteLength(out, 'latin1')
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`
    return Buffer.from(out, 'latin1')
  }
}
