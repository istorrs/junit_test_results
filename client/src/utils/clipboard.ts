export const writeClipboardText = async (text: string) => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Some browsers restrict the Clipboard API even when it is available.
    }
  }

  const activeElement = document.activeElement
  const input = document.createElement('textarea')
  input.value = text
  input.readOnly = true
  input.style.position = 'fixed'
  input.style.opacity = '0'
  input.style.pointerEvents = 'none'
  document.body.appendChild(input)

  try {
    input.focus({ preventScroll: true })
    input.select()
    if (!document.execCommand('copy')) throw new Error('Clipboard copy failed')
  } finally {
    input.remove()
    if (activeElement instanceof HTMLElement) activeElement.focus({ preventScroll: true })
  }
}

export const writeClipboardImage = (getPng: () => Promise<Blob>) => {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error(
      'Copy image requires HTTPS or localhost in a browser that supports image copying.'
    )
  }

  // Begin the write during the click, while the browser still has user activation.
  const png = getPng()
  // A permission failure can reject the write before the browser reads the PNG.
  void png.catch(() => {})
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
}
