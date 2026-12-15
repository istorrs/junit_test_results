import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AttachmentViewer from './AttachmentViewer.vue'
import { useTheme } from '../composables/useTheme'

const push = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'chart-attachment' } }),
  useRouter: () => ({ push }),
}))

describe('AttachmentViewer', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:chart-preview'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    useTheme().setTheme('light')
  })

  it('renders HTML chart attachments in a script-disabled sandbox', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('<svg><text>Interface throughput</text></svg>', {
        headers: {
          'content-type': 'text/html',
          'content-disposition': 'inline; filename="Interface throughput"',
        },
      })
    )

    const wrapper = mount(AttachmentViewer)
    await flushPromises()

    const preview = wrapper.get('iframe.attachment-document')
    expect(preview.attributes('src')).toBe('blob:chart-preview')
    expect(preview.attributes('sandbox')).toBe('')
    expect(wrapper.find('pre.attachment-content').exists()).toBe(false)
    expect(wrapper.text()).toContain('Interface throughput')
  })

  it('renders SVG charts as sandboxed documents so point titles can receive hover', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('<svg><circle><title>Point 42</title></circle></svg>', {
        headers: {
          'content-type': 'image/svg+xml; charset=utf-8',
          'content-disposition': 'attachment; filename="trend.svg"',
        },
      })
    )

    const wrapper = mount(AttachmentViewer)
    await flushPromises()

    const preview = wrapper.get('iframe.attachment-svg')
    expect(preview.attributes('src')).toBe('blob:chart-preview')
    expect(preview.attributes('sandbox')).toBe('')
    expect(wrapper.find('img.attachment-image').exists()).toBe(false)
    expect(wrapper.get('a.download-link').attributes('download')).toBe('trend.svg')
  })

  it('keeps raster images in the image preview', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('png', { headers: { 'content-type': 'image/png' } })
    )

    const wrapper = mount(AttachmentViewer)
    await flushPromises()

    expect(wrapper.get('img.attachment-image').attributes('src')).toBe('blob:chart-preview')
    expect(wrapper.find('iframe.attachment-document').exists()).toBe(false)
  })

  it('bakes the dashboard theme into the SVG document, not just the iframe tag, since the sandboxed document cannot see the page theme', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" aria-label="Power > limit"><circle/></svg>',
        {
          headers: {
            'content-type': 'image/svg+xml',
            'content-disposition': 'attachment; filename="trend.svg"',
          },
        }
      )
    )
    const createObjectURL = vi.mocked(URL.createObjectURL)

    const { setTheme } = useTheme()
    setTheme('dark')

    const wrapper = mount(AttachmentViewer)
    await flushPromises()

    expect(wrapper.find('iframe.attachment-svg').exists()).toBe(true)
    const darkBlob = createObjectURL.mock.calls.at(-1)?.[0] as Blob
    const darkMarkup = await darkBlob.text()
    const svg = new DOMParser().parseFromString(darkMarkup, 'image/svg+xml').documentElement
    expect(svg.localName).toBe('svg')
    expect(svg.getAttribute('aria-label')).toBe('Power > limit')
    expect(svg.firstElementChild?.localName).toBe('style')
    expect(svg.firstElementChild?.namespaceURI).toBe(svg.namespaceURI)
    expect(darkMarkup).toContain('color-scheme:dark')
    expect(darkMarkup).toContain('background:#0d1117')

    setTheme('light')
    await flushPromises()
    const lightBlob = createObjectURL.mock.calls.at(-1)?.[0] as Blob
    const lightMarkup = await lightBlob.text()
    expect(lightMarkup).toContain('color-scheme:light')
    expect(lightMarkup).toContain('background:#ffffff')
  })
})
