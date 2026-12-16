import { describe, expect, it } from 'vitest'
import {
  applyMarkdownFormat,
  joinNoteText,
  renderMarkdown,
  splitNoteText,
  stripMarkdown,
} from '../src/utils/markdown'
import { formatNoteDate, formatNoteTimestamp } from '../src/utils/time'

describe('renderMarkdown', () => {
  it('renders headings, paragraphs and soft line breaks', () => {
    expect(renderMarkdown('# Title\n\nFirst line\nSecond line')).toBe(
      '<h1>Title</h1><p>First line<br>Second line</p>',
    )
    expect(renderMarkdown('### Sub')).toBe('<h3>Sub</h3>')
  })

  it('renders emphasis, inline code and fenced code', () => {
    expect(renderMarkdown('**bold** *italic* ~~gone~~ `a < b`')).toBe(
      '<p><strong>bold</strong> <em>italic</em> <del>gone</del> <code>a &lt; b</code></p>',
    )
    expect(renderMarkdown('```js\nconst x = 1 < 2\n```')).toBe(
      '<pre><code class="language-js">const x = 1 &lt; 2</code></pre>',
    )
    // Markdown inside code stays literal.
    expect(renderMarkdown('`**not bold**`')).toBe('<p><code>**not bold**</code></p>')
  })

  it('renders bullet, numbered, task and nested lists', () => {
    expect(renderMarkdown('- one\n- two')).toBe('<ul><li>one</li><li>two</li></ul>')
    expect(renderMarkdown('1. first\n2. second')).toBe('<ol><li>first</li><li>second</li></ol>')
    expect(renderMarkdown('- [ ] todo\n- [x] done')).toBe(
      '<ul><li class="md-task"><span class="md-check" aria-hidden="true"></span><span class="md-task-text">todo</span></li>'
      + '<li class="md-task"><span class="md-check is-checked" aria-hidden="true"></span><span class="md-task-text">done</span></li></ul>',
    )
    expect(renderMarkdown('- parent\n  - child')).toBe(
      '<ul><li>parent<ul><li>child</li></ul></li></ul>',
    )
  })

  it('renders focusable task checkboxes only when interactive tasks are requested', () => {
    const source = '- [ ] todo\n- [x] done'
    expect(renderMarkdown(source)).toContain('<span class="md-check" aria-hidden="true"></span>')
    expect(renderMarkdown(source, { interactiveTasks: true })).toBe(
      '<ul><li class="md-task"><span class="md-check" role="checkbox" aria-checked="false" tabindex="0"></span><span class="md-task-text">todo</span></li>'
      + '<li class="md-task"><span class="md-check is-checked" role="checkbox" aria-checked="true" tabindex="0"></span><span class="md-task-text">done</span></li></ul>',
    )
    // Nested tasks stay interactive too.
    expect(renderMarkdown('- parent\n  - [ ] child', { interactiveTasks: true }))
      .toContain('role="checkbox" aria-checked="false"')
  })

  it('renders quotes, horizontal rules and links', () => {
    expect(renderMarkdown('> quoted **text**')).toBe('<blockquote><p>quoted <strong>text</strong></p></blockquote>')
    expect(renderMarkdown('---')).toBe('<hr>')
    expect(renderMarkdown('[Docs](https://example.com/a?b=1&c=2)')).toBe(
      '<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">Docs</a></p>',
    )
  })

  it('renders safe http(s) images and keeps unsafe targets as text', () => {
    expect(renderMarkdown('![Logo](https://example.com/logo.png)')).toBe(
      '<p><img src="https://example.com/logo.png" alt="Logo" loading="lazy" referrerpolicy="no-referrer"></p>',
    )
    expect(renderMarkdown('![x](javascript:alert(1))')).toBe('<p>x</p>')
    expect(renderMarkdown('![x](file:///Users/me/a.png)')).toBe('<p>x</p>')
    expect(renderMarkdown('![a" onerror="x](https://example.com/a.png)')).not.toContain('" onerror=')
  })

  it('renders GFM pipe tables with alignment and inline formatting', () => {
    const source = [
      '| Name | Value | Note |',
      '| :--- | :---: | ---: |',
      '| **A** | 1 | `x` |',
      '| B | 2 | [link](https://example.com) |',
    ].join('\n')
    expect(renderMarkdown(source)).toBe(
      '<div class="md-table-wrap"><table><thead><tr>'
      + '<th class="md-align-left">Name</th><th class="md-align-center">Value</th><th class="md-align-right">Note</th>'
      + '</tr></thead><tbody>'
      + '<tr><td class="md-align-left"><strong>A</strong></td><td class="md-align-center">1</td><td class="md-align-right"><code>x</code></td></tr>'
      + '<tr><td class="md-align-left">B</td><td class="md-align-center">2</td><td class="md-align-right"><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></td></tr>'
      + '</tbody></table></div>',
    )
    // A separator without a pipe is still a horizontal rule, not a table.
    expect(renderMarkdown('---')).toBe('<hr>')
    // Table cells are escaped like any other note text.
    expect(renderMarkdown('| <b>x</b> |\n| --- |\n| <script> |'))
      .toContain('&lt;b&gt;x&lt;/b&gt;')
  })

  it('escapes raw HTML and rejects unsafe link targets', () => {
    expect(renderMarkdown('<img src=x onerror=alert(1)>')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>')
    expect(renderMarkdown('<script>alert(1)</script>')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
    expect(renderMarkdown('[click](javascript:alert(1))')).toBe('<p>click</p>')
    expect(renderMarkdown('[local](file:///Users/me/a.html)')).toBe('<p>local</p>')
    expect(renderMarkdown('[quote](https://example.com/"onmouseover="x)')).not.toContain('onmouseover="')
  })
})

describe('stripMarkdown', () => {
  it('flattens markdown syntax into a single plain-text line', () => {
    expect(stripMarkdown('# Heading\n\n- **bold** item\n- [x] done\n\n> quote with [link](https://example.com)'))
      .toBe('Heading bold item done quote with link')
  })

  it('keeps code content and removes fences', () => {
    expect(stripMarkdown('```js\nconst a = 1\n```')).toBe('const a = 1')
  })

  it('flattens table syntax and image alt text', () => {
    expect(stripMarkdown('| A | B |\n| --- | --- |\n| one | two |')).toBe('A B one two')
    expect(stripMarkdown('![Logo](https://example.com/logo.png)')).toBe('Logo')
  })
})

describe('note title and body helpers', () => {
  it('splits the first line from the rest and round-trips', () => {
    expect(splitNoteText('Title\nBody line 1\nBody line 2')).toEqual({ title: 'Title', body: 'Body line 1\nBody line 2' })
    expect(splitNoteText('Only title')).toEqual({ title: 'Only title', body: '' })
    expect(joinNoteText('Title', 'Body')).toBe('Title\nBody')
    expect(joinNoteText('Title', '')).toBe('Title')
    // An empty title keeps the body from sliding up into the title slot.
    const text = joinNoteText('', 'Body only')
    expect(text).toBe('\nBody only')
    expect(splitNoteText(text)).toEqual({ title: '', body: 'Body only' })
  })
})

describe('applyMarkdownFormat', () => {
  it('wraps and unwraps bold and italic around the selection', () => {
    expect(applyMarkdownFormat('hello world', 6, 11, 'bold')).toEqual({
      value: 'hello **world**', selectionStart: 8, selectionEnd: 13,
    })
    expect(applyMarkdownFormat('hello **world**', 8, 13, 'bold')).toEqual({
      value: 'hello world', selectionStart: 6, selectionEnd: 11,
    })
    expect(applyMarkdownFormat('word', 0, 4, 'italic').value).toBe('*word*')
    expect(applyMarkdownFormat('**word**', 2, 6, 'bold').value).toBe('word')
    expect(applyMarkdownFormat('word', 0, 4, 'strikethrough').value).toBe('~~word~~')
    expect(applyMarkdownFormat('~~word~~', 2, 6, 'strikethrough').value).toBe('word')
  })

  it('inserts an empty marker pair and places the cursor inside', () => {
    expect(applyMarkdownFormat('', 0, 0, 'bold')).toEqual({
      value: '****', selectionStart: 2, selectionEnd: 2,
    })
  })

  it('toggles line prefixes for headings, lists and quotes', () => {
    expect(applyMarkdownFormat('line', 0, 0, 'heading').value).toBe('## line')
    expect(applyMarkdownFormat('## line', 0, 0, 'heading').value).toBe('line')
    expect(applyMarkdownFormat('one\ntwo', 0, 7, 'bulletList').value).toBe('- one\n- two')
    expect(applyMarkdownFormat('one\ntwo', 0, 7, 'numberedList').value).toBe('1. one\n2. two')
    expect(applyMarkdownFormat('one\ntwo', 0, 7, 'checklist').value).toBe('- [ ] one\n- [ ] two')
    expect(applyMarkdownFormat('quote', 0, 0, 'quote').value).toBe('> quote')
    // Switching list kinds replaces the old marker instead of stacking it.
    expect(applyMarkdownFormat('- one', 0, 0, 'numberedList').value).toBe('1. one')
    expect(applyMarkdownFormat('- [ ] one', 0, 0, 'bulletList').value).toBe('- one')
  })

  it('formats code inline or as a fenced block', () => {
    expect(applyMarkdownFormat('let x', 0, 5, 'code').value).toBe('`let x`')
    expect(applyMarkdownFormat('a\nb', 0, 3, 'code')).toEqual({
      value: '```\na\nb\n```', selectionStart: 4, selectionEnd: 7,
    })
  })

  it('builds links from selection text or a selected URL', () => {
    const text = applyMarkdownFormat('see docs', 4, 8, 'link', 'link')
    expect(text.value).toBe('see [docs](https://)')
    expect(text.value.slice(text.selectionStart, text.selectionEnd)).toBe('https://')

    const fromUrl = applyMarkdownFormat('https://example.com', 0, 19, 'link', 'link')
    expect(fromUrl.value).toBe('[link](https://example.com)')
    expect(fromUrl.value.slice(fromUrl.selectionStart, fromUrl.selectionEnd)).toBe('link')
  })
})

describe('note date formatting', () => {
  const now = new Date(2026, 11, 15, 18, 0).getTime()

  it('shows clock time today, yesterday, weekday, then short dates', () => {
    expect(formatNoteDate(new Date(2026, 11, 15, 14, 5).getTime(), 'en', now)).toBe('14:05')
    expect(formatNoteDate(new Date(2026, 11, 14, 9, 0).getTime(), 'en', now)).toBe('yesterday')
    expect(formatNoteDate(new Date(2026, 11, 11, 9, 0).getTime(), 'en', now)).toBe('Fri')
    expect(formatNoteDate(new Date(2026, 11, 1, 9, 0).getTime(), 'en', now)).toBe('Dec 1')
    expect(formatNoteDate(new Date(2025, 11, 1, 9, 0).getTime(), 'en', now)).toBe('12/1/2025')
  })

  it('formats a full timestamp for the editor meta line', () => {
    expect(formatNoteTimestamp(new Date(2026, 11, 15, 14, 5).getTime(), 'en'))
      .toBe('Dec 15, 2026, 2:05 PM')
  })
})
