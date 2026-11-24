import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AddCardModal } from '../src/components/AddCardModal'
import { initLocale } from '../src/i18n'
import type { AppSettings } from '../src/types'

describe('local icon upload', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    await initLocale('en')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('downscales the selected image and saves it as an upload icon', async () => {
    class FakeFileReader {
      result = 'data:image/png;base64,AAAA'
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      readAsDataURL(): void { this.onload?.() }
    }
    class FakeImage {
      naturalWidth = 256
      naturalHeight = 128
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { this.onload?.() }
    }

    vi.stubGlobal('FileReader', FakeFileReader)
    vi.stubGlobal('Image', FakeImage)
    const drawImage = vi.fn()
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => ({ drawImage }),
    })
    Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
      configurable: true,
      value: () => 'data:image/webp;base64,SMALL',
    })

    const modal = new AddCardModal(() => ({ iconStyle: 'line' } as AppSettings))
    const pending = modal.open('add')
    document.querySelector<HTMLInputElement>('#cardNameInput')!.value = 'Intranet'
    document.querySelector<HTMLInputElement>('#cardUrlInput')!.value = 'intranet.example.com'

    const input = document.querySelector<HTMLInputElement>('#cardIconUpload')!
    const file = new File([new Uint8Array(4)], 'logo.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await Promise.resolve()
    await Promise.resolve()

    expect(document.querySelector<HTMLElement>('#uploadPreviewOption')!.style.display).toBe('flex')
    expect(drawImage).toHaveBeenCalledTimes(1)
    const call = drawImage.mock.calls[0]
    expect(call.slice(1, 5)).toEqual([64, 0, 128, 128])

    document.querySelector<HTMLButtonElement>('#modalSaveBtn')!.click()
    const result = await pending
    expect(result?.icon.type).toBe('upload')
    expect(result?.icon.value).toBe('data:image/webp;base64,SMALL')
  })
})
