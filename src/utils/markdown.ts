import { escAttr, escHtml, validateUrl } from './escHtml'

/**
 * A small, dependency-free Markdown renderer for notes.
 *
 * It is intentionally a subset: headings, paragraphs, bold / italic /
 * strikethrough, inline code, fenced code, bullet / numbered / task lists,
 * quotes, horizontal rules, GFM pipe tables, safe http(s) images and links.
 * Everything is HTML-escaped before any markup is generated, so note text can
 * never inject elements or attributes into the page.
 */

export type MarkdownFormat =
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'heading'
  | 'bulletList'
  | 'numberedList'
  | 'checklist'
  | 'quote'
  | 'code'
  | 'link'

export interface MarkdownEdit {
  value: string
  selectionStart: number
  selectionEnd: number
}

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const FENCE_RE = /^\s*```(\S*)\s*$/
const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
const TASK_RE = /^\[([ xX])\]\s+(.*)$/
const QUOTE_RE = /^\s*>\s?(.*)$/

export interface MarkdownRenderOptions {
  /** Render task checkboxes as focusable controls that a host can toggle. */
  interactiveTasks?: boolean
}

/** Render note Markdown to safe HTML. */
export function renderMarkdown(source: string, options: MarkdownRenderOptions = {}): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  let paragraph: string[] = []

  const flushParagraph = () => {
    if (paragraph.length === 0) return
    out.push(`<p>${paragraph.map(line => renderInline(line)).join('<br>')}</p>`)
    paragraph = []
  }

  while (i < lines.length) {
    const line = lines[i]

    if (!line.trim()) {
      flushParagraph()
      i++
      continue
    }

    const fence = FENCE_RE.exec(line)
    if (fence) {
      flushParagraph()
      const code: string[] = []
      i++
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i])
        i++
      }
      i++ // closing fence (or past EOF)
      const lang = fence[1] ? ` class="language-${escAttr(fence[1].replace(/[^\w-]/g, ''))}"` : ''
      out.push(`<pre><code${lang}>${escHtml(code.join('\n'))}</code></pre>`)
      continue
    }

    const heading = HEADING_RE.exec(line)
    if (heading) {
      flushParagraph()
      const level = heading[1].length
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`)
      i++
      continue
    }

    if (HR_RE.test(line)) {
      flushParagraph()
      out.push('<hr>')
      i++
      continue
    }

    if (QUOTE_RE.test(line)) {
      flushParagraph()
      const quoteLines: string[] = []
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        quoteLines.push(QUOTE_RE.exec(lines[i])![1])
        i++
      }
      out.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'))}</blockquote>`)
      continue
    }

    const listStart = LIST_RE.exec(line)
    if (listStart) {
      flushParagraph()
      const indent = listStart[1].replace(/\t/g, '  ').length
      const parsed = parseList(lines, i, indent, options.interactiveTasks === true)
      out.push(parsed.html)
      i = parsed.next
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line)
      const separator = splitTableRow(lines[i + 1])
      if (header.length > 0 && header.length === separator.length) {
        flushParagraph()
        const alignments = separator.map(tableAlignment)
        const rows: string[][] = []
        i += 2
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(splitTableRow(lines[i]))
          i++
        }
        out.push(renderTable(header, alignments, rows))
        continue
      }
    }

    paragraph.push(line)
    i++
  }

  flushParagraph()
  return out.join('')
}

function isTableSeparator(line: string): boolean {
  if (!line.includes('|') || !line.includes('-')) return false
  const cells = splitTableRow(line)
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell))
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1)
  return trimmed
    .split(/(?<!\\)\|/)
    .map(cell => cell.replace(/\\\|/g, '|').trim())
}

function tableAlignment(cell: string): '' | 'left' | 'center' | 'right' {
  const left = cell.startsWith(':')
  const right = cell.endsWith(':')
  if (left && right) return 'center'
  if (right) return 'right'
  if (left) return 'left'
  return ''
}

function renderTable(header: string[], alignments: string[], rows: string[][]): string {
  const cell = (tag: 'th' | 'td', text: string, align: string) =>
    `<${tag}${align ? ` class="md-align-${align}"` : ''}>${renderInline(text)}</${tag}>`
  const head = `<tr>${header.map((text, index) => cell('th', text, alignments[index] ?? '')).join('')}</tr>`
  const body = rows.length > 0
    ? `<tbody>${rows.map(row => {
      const cells = header.map((_, index) => cell('td', row[index] ?? '', alignments[index] ?? ''))
      return `<tr>${cells.join('')}</tr>`
    }).join('')}</tbody>`
    : ''
  return `<div class="md-table-wrap"><table><thead>${head}</thead>${body}</table></div>`
}

interface ListItemBuild {
  content: string
  children: string
  className?: string
}

function parseList(
  lines: string[],
  start: number,
  baseIndent: number,
  interactiveTasks = false,
): { html: string; next: number } {
  const first = LIST_RE.exec(lines[start])!
  const ordered = /^\d/.test(first[2])
  const tag = ordered ? 'ol' : 'ul'
  const items: ListItemBuild[] = []
  let i = start

  while (i < lines.length) {
    const match = LIST_RE.exec(lines[i])
    if (!match) break
    const indent = match[1].replace(/\t/g, '  ').length
    if (indent < baseIndent) break

    if (indent > baseIndent) {
      if (items.length === 0) break
      const nested = parseList(lines, i, indent, interactiveTasks)
      items[items.length - 1].children += nested.html
      i = nested.next
      continue
    }

    if (/^\d/.test(match[2]) !== ordered) break
    const task = TASK_RE.exec(match[3])
    if (task) {
      const checked = task[1].toLowerCase() === 'x'
      const check = interactiveTasks
        ? `<span class="md-check${checked ? ' is-checked' : ''}" role="checkbox" aria-checked="${checked}" tabindex="0"></span>`
        : `<span class="md-check${checked ? ' is-checked' : ''}" aria-hidden="true"></span>`
      items.push({
        className: 'md-task',
        content: check + `<span class="md-task-text">${renderInline(task[2])}</span>`,
        children: '',
      })
    } else {
      items.push({ content: renderInline(match[3]), children: '' })
    }
    i++
  }

  const body = items
    .map(item => `<li${item.className ? ` class="${item.className}"` : ''}>${item.content}${item.children}</li>`)
    .join('')
  return { html: `<${tag}>${body}</${tag}>`, next: i }
}

function renderInline(text: string): string {
  // Code spans win over every other inline rule.
  const codeRe = /`([^`\n]+)`/g
  const parts: string[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = codeRe.exec(text))) {
    parts.push(renderInlineText(text.slice(last, match.index)))
    parts.push(`<code>${escHtml(match[1])}</code>`)
    last = codeRe.lastIndex
  }
  parts.push(renderInlineText(text.slice(last)))
  return parts.join('')
}

function renderInlineText(text: string): string {
  // Allow one level of balanced parentheses inside the URL, so
  // `javascript:alert(1)` is parsed as a whole link target and rejected.
  const inlineRe = /!\[([^\]\n]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)|\[([^\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g
  const pieces: ({ text: string } | { html: string })[] = []
  let last = 0
  let match: RegExpExecArray | null
  while ((match = inlineRe.exec(text))) {
    pieces.push({ text: text.slice(last, match.index) })
    pieces.push({
      html: match[1] !== undefined
        ? renderImage(match[1], match[2])
        : renderLink(match[3], match[4]),
    })
    last = inlineRe.lastIndex
  }
  pieces.push({ text: text.slice(last) })
  return pieces.map(piece => ('html' in piece ? piece.html : applyEmphasis(escHtml(piece.text)))).join('')
}

function renderImage(alt: string, rawUrl: string): string {
  const url = validateUrl(rawUrl)
  // Images load from the network only; local file and relative targets stay text.
  if (!url || !/^https?:\/\//i.test(url)) return applyEmphasis(escHtml(alt))
  return `<img src="${escAttr(url)}" alt="${escAttr(alt)}" loading="lazy" referrerpolicy="no-referrer">`
}

function renderLink(label: string, rawUrl: string): string {
  const safeLabel = applyEmphasis(escHtml(label))
  const url = validateUrl(rawUrl)
  // Note links are for the web; local file / relative targets stay plain text.
  if (!url || !/^https?:\/\//i.test(url)) return safeLabel
  return `<a href="${escAttr(url)}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`
}

function applyEmphasis(text: string): string {
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\n]+)_(?=[^_\w]|$)/g, '$1<em>$2</em>')
}

/** Flatten note Markdown to a single plain-text line (list snippets, search). */
export function stripMarkdown(source: string): string {
  return source
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*```[^\n]*$/gm, ' ')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/gm, '')
    .replace(/\s*\|\s*/g, ' ')
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(^|[^_\w])_([^_\n]+)_(?=[^_\w]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Split a note into its first line (title) and the remaining Markdown body. */
export function splitNoteText(text: string): { title: string; body: string } {
  const normalized = text.replace(/\r\n?/g, '\n')
  const index = normalized.indexOf('\n')
  if (index === -1) return { title: normalized, body: '' }
  return { title: normalized.slice(0, index), body: normalized.slice(index + 1) }
}

/**
 * Recombine title + body. An empty title keeps a leading newline so the body
 * still round-trips as the body instead of becoming the first line.
 */
export function joinNoteText(title: string, body: string): string {
  const cleanTitle = title.replace(/\s*\n\s*/g, ' ').trim()
  return body ? `${cleanTitle}\n${body}` : cleanTitle
}

interface LineFormatSpec {
  detect: RegExp
  strip: RegExp
  prefix: string | ((index: number) => string)
}

const LINE_FORMATS: Record<'heading' | 'bulletList' | 'numberedList' | 'checklist' | 'quote', LineFormatSpec> = {
  heading: { detect: /^#{1,6}\s+/, strip: /^#{1,6}\s+/, prefix: '## ' },
  bulletList: {
    detect: /^[-*+]\s+(?!\[[ xX]\])/,
    strip: /^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/,
    prefix: '- ',
  },
  numberedList: {
    detect: /^\d+[.)]\s+/,
    strip: /^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/,
    prefix: index => `${index + 1}. `,
  },
  checklist: {
    detect: /^[-*+]\s+\[[ xX]\]\s+/,
    strip: /^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/,
    prefix: '- [ ] ',
  },
  quote: { detect: /^>\s?/, strip: /^>\s?/, prefix: '> ' },
}

/**
 * Apply a formatting action to a textarea's value + selection. Pure so it can
 * be unit-tested without a DOM; the widget writes the result back.
 */
export function applyMarkdownFormat(
  value: string,
  start: number,
  end: number,
  format: MarkdownFormat,
  placeholder = 'link',
): MarkdownEdit {
  const s = Math.max(0, Math.min(start, value.length))
  const e = Math.max(s, Math.min(end, value.length))
  const selected = value.slice(s, e)

  if (format === 'bold' || format === 'italic' || format === 'strikethrough') {
    const marker = format === 'bold' ? '**' : format === 'strikethrough' ? '~~' : '*'
    return toggleWrap(value, s, e, marker, marker)
  }

  if (format === 'code') {
    if (!selected.includes('\n')) return toggleWrap(value, s, e, '`', '`')
    if (selected.startsWith('```') && selected.endsWith('```') && selected.length >= 6) {
      const inner = selected.slice(3, -3).replace(/^\n/, '').replace(/\n$/, '')
      return { value: value.slice(0, s) + inner + value.slice(e), selectionStart: s, selectionEnd: s + inner.length }
    }
    const fenced = `\`\`\`\n${selected}\n\`\`\``
    return { value: value.slice(0, s) + fenced + value.slice(e), selectionStart: s + 4, selectionEnd: s + 4 + selected.length }
  }

  if (format === 'link') {
    const urlRe = /^https?:\/\/\S+$/i
    if (urlRe.test(selected.trim())) {
      const url = selected.trim()
      const label = placeholder
      const inserted = `[${label}](${url})`
      return {
        value: value.slice(0, s) + inserted + value.slice(e),
        selectionStart: s + 1,
        selectionEnd: s + 1 + label.length,
      }
    }
    const label = selected || placeholder
    const inserted = `[${label}](https://)`
    const urlStart = s + label.length + 3
    return {
      value: value.slice(0, s) + inserted + value.slice(e),
      selectionStart: urlStart,
      selectionEnd: urlStart + 'https://'.length,
    }
  }

  return applyLineFormat(value, s, e, LINE_FORMATS[format])
}

function toggleWrap(value: string, start: number, end: number, prefix: string, suffix: string): MarkdownEdit {
  const selected = value.slice(start, end)
  if (selected.length >= prefix.length + suffix.length
    && selected.startsWith(prefix) && selected.endsWith(suffix)) {
    const inner = selected.slice(prefix.length, selected.length - suffix.length)
    return {
      value: value.slice(0, start) + inner + value.slice(end),
      selectionStart: start,
      selectionEnd: start + inner.length,
    }
  }
  if (start >= prefix.length && value.slice(start - prefix.length, start) === prefix
    && value.slice(end, end + suffix.length) === suffix) {
    const next = value.slice(0, start - prefix.length) + selected + value.slice(end + suffix.length)
    return { value: next, selectionStart: start - prefix.length, selectionEnd: end - prefix.length }
  }
  const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end)
  return {
    value: next,
    selectionStart: start + prefix.length,
    selectionEnd: start + prefix.length + selected.length,
  }
}

function applyLineFormat(
  value: string,
  start: number,
  end: number,
  spec: LineFormatSpec,
): MarkdownEdit {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const blockEnd = end > start && value[end - 1] === '\n' ? end - 1 : end
  let lineEnd = value.indexOf('\n', blockEnd)
  if (lineEnd === -1) lineEnd = value.length

  const block = value.slice(lineStart, lineEnd)
  const lines = block.split('\n')
  const contentLines = lines.filter(line => line.trim().length > 0)
  const targets = contentLines.length > 0 ? contentLines : [lines[0] ?? '']
  const allPrefixed = targets.every(line => spec.detect.test(line))

  let index = 0
  const nextLines = lines.map(line => {
    if (line.trim().length === 0) return line
    if (allPrefixed) return line.replace(spec.detect, '')
    const prefix = typeof spec.prefix === 'function' ? spec.prefix(index) : spec.prefix
    index++
    return prefix + line.replace(spec.strip, '')
  })

  const nextBlock = nextLines.join('\n')
  return {
    value: value.slice(0, lineStart) + nextBlock + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + nextBlock.length,
  }
}
