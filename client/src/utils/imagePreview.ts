interface ImageSize {
  width: number
  height: number
}

export const addSvgStyles = (markup: string, css: string) => {
  const document = new DOMParser().parseFromString(markup, 'image/svg+xml')
  const root = document.documentElement
  if (root.localName !== 'svg') return markup
  const style = document.createElementNS(root.namespaceURI, 'style')
  style.textContent = css
  root.insertBefore(style, root.firstChild)
  return new XMLSerializer().serializeToString(document)
}

export const readSvgSize = (markup: string): ImageSize | null => {
  const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
  const viewBox = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  if (viewBox?.length !== 4 || !viewBox.every(Number.isFinite)) return null
  const [, , width = 0, height = 0] = viewBox
  return width > 0 && height > 0 && Number.isFinite(width / height) ? { width, height } : null
}

export const extractInlineChart = (markup: string) => {
  const template = document.createElement('template')
  template.innerHTML = markup
  const charts = template.content.querySelectorAll('svg')
  if (charts.length !== 1 || !charts[0]) return null

  const chart = charts[0]
  const firstChild = chart.firstChild
  template.content.querySelectorAll('style').forEach((style) => {
    if (chart.contains(style)) return
    const svgStyle = document.createElementNS(chart.namespaceURI, 'style')
    svgStyle.textContent = style.textContent
    const media = style.getAttribute('media')
    if (media) svgStyle.setAttribute('media', media)
    chart.insertBefore(svgStyle, firstChild)
  })
  return new XMLSerializer().serializeToString(chart)
}

export const renderImageAsPng = async (
  source: string,
  size?: ImageSize | null,
  scheme?: string
) => {
  const image = new Image()
  if (scheme) {
    // The SVG image takes its preferred color scheme from the embedding element.
    image.style.colorScheme = scheme
    image.style.position = 'fixed'
    image.style.visibility = 'hidden'
    image.setAttribute('aria-hidden', 'true')
    document.body.appendChild(image)
  }

  try {
    image.src = source
    await image.decode()
    const { width, height } = size ?? { width: image.naturalWidth, height: image.naturalHeight }
    if (!width || !height) throw new Error('Image has no dimensions')
    const scale = Math.min(size ? 2 : 1, 4096 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image rendering is unavailable')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((png) => {
        if (png) resolve(png)
        else reject(new Error('Image could not be encoded'))
      }, 'image/png')
    })
  } finally {
    image.remove()
  }
}
