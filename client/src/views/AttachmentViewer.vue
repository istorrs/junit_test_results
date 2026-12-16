<template>
  <div class="attachment-viewer">
    <header class="viewer-header">
      <div>
        <h1>{{ fileName || 'Attachment' }}</h1>
        <p v-if="contentType">{{ contentType }}</p>
      </div>
      <div class="viewer-actions">
        <a v-if="objectUrl" :href="objectUrl" :download="fileName" class="download-link">
          Download
        </a>
        <Button
          v-if="
            !loading && !error && (textContent !== null || (isImage && objectUrl) || inlineChart)
          "
          type="button"
          class="copy-attachment"
          variant="secondary"
          :aria-label="`${copyState === 'error' ? 'Retry copying' : 'Copy'} ${copyKind}`"
          :disabled="copyState === 'copying'"
          @click="copyAttachment"
        >
          {{ copyState === 'copied' ? 'Copied' : copyLabel }}
        </Button>
        <Button variant="secondary" @click="closeViewer">Close</Button>
      </div>
      <span class="copy-feedback" role="status">{{ copyFeedback }}</span>
    </header>
    <p v-if="copyState === 'error'" class="copy-error">{{ copyFeedback }}</p>

    <div v-if="loading" class="viewer-state">Loading attachment…</div>
    <div v-else-if="error" class="viewer-state error" role="alert">{{ error }}</div>
    <!-- renderAnsi escapes attachment text before adding its ANSI color spans. -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <pre
      v-else-if="textContent !== null"
      ref="textPreview"
      class="attachment-content"
      v-html="ansiHtml"
    ></pre>
    <div
      v-else-if="isDocument && previewUrl"
      class="attachment-frame"
      :class="{ 'attachment-frame-sized': svgAspectRatio !== null }"
    >
      <div class="attachment-zoom-controls">
        <button v-if="zoom !== 1" type="button" class="zoom-reset" @click="resetZoom">Reset</button>
        <button
          type="button"
          class="zoom-button"
          :disabled="zoom <= MIN_ZOOM"
          aria-label="Zoom out"
          @click="zoomOut"
        >
          −
        </button>
        <span class="zoom-level">{{ Math.round(zoom * 100) }}%</span>
        <button
          type="button"
          class="zoom-button"
          :disabled="zoom >= MAX_ZOOM"
          aria-label="Zoom in"
          @click="zoomIn"
        >
          +
        </button>
      </div>
      <div
        class="attachment-frame-scroll"
        :class="{ 'attachment-frame-fit': svgAspectRatio !== null, 'attachment-frame-svg': isSvg }"
        :style="frameStyle"
      >
        <div class="attachment-frame-spacer">
          <iframe
            :src="previewUrl"
            :title="fileName"
            :class="['attachment-document', { 'attachment-svg': isSvg }]"
            sandbox=""
          ></iframe>
        </div>
      </div>
    </div>
    <img
      v-else-if="isImage && objectUrl"
      :src="objectUrl"
      :alt="fileName"
      class="attachment-image"
    />
    <div v-else class="viewer-state">
      Preview is unavailable for this file type. Use Download to save the attachment.
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from '../components/shared/Button.vue'
import { renderAnsi } from '../utils/ansi'
import { writeClipboardImage, writeClipboardText } from '../utils/clipboard'
import {
  addSvgStyles,
  extractInlineChart,
  readSvgSize,
  renderImageAsPng,
} from '../utils/imagePreview'
import { useTheme } from '../composables/useTheme'

const route = useRoute()
const router = useRouter()
const { currentTheme } = useTheme()
const loading = ref(true)
const error = ref('')
const fileName = ref('attachment')
const contentType = ref('')
const textContent = ref<string | null>(null)
const textPreview = ref<HTMLPreElement>()
const copyState = ref<'idle' | 'copying' | 'copied' | 'error'>('idle')
const copyKind = computed(() => (textContent.value !== null ? 'attachment text' : 'image'))
const copyLabel = computed(() => (textContent.value !== null ? 'Copy' : 'Copy image'))
const copyFeedback = computed(() => {
  if (copyState.value === 'copied') return `Copied ${copyKind.value} to clipboard`
  if (copyState.value === 'error') {
    if (copyKind.value === 'image' && !window.isSecureContext) {
      return 'Copying images requires HTTPS or localhost. Use Download on this connection.'
    }
    return `Could not copy ${copyKind.value}. Try again or use Download.`
  }
  return ''
})

const copyAttachment = async () => {
  copyState.value = 'copying'
  try {
    if (textPreview.value) {
      await writeClipboardText(textPreview.value.textContent ?? '')
    } else {
      await writeClipboardImage(copyImageAsPng)
    }
    copyState.value = 'copied'
  } catch {
    copyState.value = 'error'
  }
}
const objectUrl = ref('')
const previewUrl = ref('')
const documentMarkup = ref<string | null>(null)
const inlineChart = ref<string | null>(null)
const svgSize = ref<ReturnType<typeof readSvgSize>>(null)
const svgAspectRatio = computed(() => {
  const size = svgSize.value
  return size ? size.width / size.height : null
})

const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.25
const zoom = ref(1)
const isImage = computed(() => contentType.value.startsWith('image/'))
const isHtml = computed(() => contentType.value === 'text/html')
const isSvg = computed(() => contentType.value === 'image/svg+xml')
const isDocument = computed(() => isHtml.value || isSvg.value)
const ansiHtml = computed(() =>
  textContent.value === null ? '' : renderAnsi(textContent.value, currentTheme.value)
)

// The sandboxed iframe's document has its own opaque origin, so it never
// sees the dashboard's `data-theme` or CSS custom properties — the only way
// to make an attachment follow the theme toggle is to bake matching colors
// into its own markup before blobbing it.
const THEME_COLORS = {
  light: { bg: '#ffffff', scheme: 'light' },
  dark: { bg: '#0d1117', scheme: 'dark' },
} as const

const themeDocument = (markup: string, kind: 'html' | 'svg', theme: keyof typeof THEME_COLORS) => {
  const { bg, scheme } = THEME_COLORS[theme]
  if (kind === 'svg') {
    const fit = svgAspectRatio.value ? 'width:100%;height:100%;display:block;' : ''
    const css = `:root{color-scheme:${scheme};background:${bg};${fit}}`
    return new Blob([addSvgStyles(markup, css)], {
      type: 'image/svg+xml',
    })
  }
  let scrollbarStyles = ''
  if (scheme === 'dark') {
    const rootStyle = getComputedStyle(document.documentElement)
    const thumb = rootStyle.getPropertyValue('--scrollbar-thumb').trim()
    const track = rootStyle.getPropertyValue('--scrollbar-track').trim()
    if (thumb && track) {
      scrollbarStyles = `
        :root{scrollbar-color:${thumb} ${track}}
        @supports not (scrollbar-color: auto) {
          ::-webkit-scrollbar{width:12px;height:12px}
          ::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:${track}}
          ::-webkit-scrollbar-thumb{background:${thumb};border:2px solid ${track};border-radius:6px}
        }`
    }
  }
  const style = `<style>:root{color-scheme:${scheme}}html,body{background:${bg};margin:0}${scrollbarStyles}</style>`
  if (/<head[^>]*>/i.test(markup)) {
    return new Blob([markup.replace(/<head([^>]*)>/i, `<head$1>${style}`)], { type: 'text/html' })
  }
  return new Blob([`${style}${markup}`], { type: 'text/html' })
}

const copyImageAsPng = async () => {
  const chart = isSvg.value ? documentMarkup.value : inlineChart.value
  if (!chart) return renderImageAsPng(objectUrl.value)

  const theme = currentTheme.value
  const size = svgSize.value ?? readSvgSize(chart)
  const source = URL.createObjectURL(themeDocument(chart, 'svg', theme))
  try {
    return await renderImageAsPng(source, size, THEME_COLORS[theme].scheme)
  } finally {
    URL.revokeObjectURL(source)
  }
}

const parseFilename = (header: string | null) => {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (encoded) return decodeURIComponent(encoded)
  return header?.match(/filename="([^"]+)"/i)?.[1] ?? 'attachment'
}

const loadAttachment = async () => {
  try {
    const response = await fetch(
      `/api/v1/attachments/${encodeURIComponent(String(route.params.id))}`
    )
    if (!response.ok) throw new Error(`Attachment request failed with HTTP ${response.status}`)

    const blob = await response.blob()
    contentType.value = (
      (response.headers.get('content-type') || blob.type || '').split(';')[0] || ''
    )
      .trim()
      .toLowerCase()
    fileName.value = parseFilename(response.headers.get('content-disposition'))
    objectUrl.value = URL.createObjectURL(blob)
    if (
      (contentType.value.startsWith('text/') && contentType.value !== 'text/html') ||
      contentType.value === 'application/json'
    ) {
      textContent.value = await blob.text()
    } else if (isHtml.value || isSvg.value) {
      const markup = await blob.text()
      if (isSvg.value) svgSize.value = readSvgSize(markup)
      else inlineChart.value = extractInlineChart(markup)
      documentMarkup.value = markup
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Failed to load attachment'
  } finally {
    loading.value = false
  }
}

const closeViewer = () => {
  window.close()
  if (!window.closed) router.push('/cases')
}

// Rebuild (and reload) the iframe's document whenever the dashboard theme
// toggles, since the sandboxed document can't react to it on its own.
watchEffect(() => {
  if (!documentMarkup.value) return
  const kind = isSvg.value ? 'svg' : 'html'
  const blob = themeDocument(documentMarkup.value, kind, currentTheme.value)
  const next = URL.createObjectURL(blob)
  const previous = previewUrl.value
  previewUrl.value = next
  if (previous) URL.revokeObjectURL(previous)
})

const zoomIn = () => {
  zoom.value = Math.min(MAX_ZOOM, Math.round((zoom.value + ZOOM_STEP) * 100) / 100)
}
const zoomOut = () => {
  zoom.value = Math.max(MIN_ZOOM, Math.round((zoom.value - ZOOM_STEP) * 100) / 100)
}
const resetZoom = () => {
  zoom.value = 1
}

const frameStyle = computed(() => ({
  '--chart-ratio': svgAspectRatio.value ?? undefined,
  '--chart-zoom': zoom.value,
}))

onMounted(loadAttachment)
onUnmounted(() => {
  if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
</script>

<style scoped>
.attachment-viewer {
  display: flex;
  flex-direction: column;
  width: min(1400px, 100%);
  height: calc(100vh - 12rem);
  height: calc(100dvh - 12rem);
  min-height: 0;
  margin: 0 auto;
  padding: 2rem;
  overflow: hidden;
}
.viewer-header,
.viewer-actions {
  display: flex;
  align-items: center;
}
.viewer-header {
  flex: 0 0 auto;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}
.viewer-header h1,
.viewer-header p {
  margin: 0;
}
.viewer-header p {
  margin-top: 0.25rem;
  color: var(--text-secondary);
}
.viewer-actions {
  flex-wrap: wrap;
  gap: 0.75rem;
}
.copy-attachment {
  min-width: 5rem;
}
.copy-feedback {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.copy-error {
  margin: 0 0 0.5rem;
  color: var(--error-color);
  font-size: 0.875rem;
}
.download-link {
  padding: 0.5rem 1rem;
  color: white;
  background: var(--primary-color);
  border-radius: 0.375rem;
  text-decoration: none;
}
.attachment-content,
.viewer-state {
  margin: 0;
  padding: 1.25rem;
  color: var(--text-primary);
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 0.5rem;
}
.attachment-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--text-primary);
  background: var(--bg-primary);
  font:
    0.875rem/1.5 ui-monospace,
    SFMono-Regular,
    Menlo,
    Monaco,
    Consolas,
    monospace;
}
.attachment-content :deep(span) {
  font-family: inherit;
  line-height: inherit;
}
.attachment-image {
  display: block;
  max-width: 100%;
  max-height: 100%;
  margin: 0 auto;
  border: 1px solid var(--border-color);
  border-radius: 0.5rem;
}
.attachment-frame {
  --frame-gap: 0.5rem;
  --zoom-toolbar-height: 1.75rem;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  gap: var(--frame-gap);
}
.attachment-frame-sized {
  container-type: size;
}
.attachment-zoom-controls {
  display: flex;
  align-items: center;
  align-self: flex-end;
  min-height: var(--zoom-toolbar-height);
  gap: 0.5rem;
}
.zoom-button {
  width: 1.75rem;
  height: 1.75rem;
  padding: 0;
  color: var(--text-primary);
  font-size: 1rem;
  line-height: 1;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  cursor: pointer;
}
.zoom-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.zoom-level {
  width: 3.5rem;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
  font-size: 0.875rem;
  text-align: center;
}
.zoom-reset {
  padding: 0.25rem 0.625rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  background: transparent;
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  cursor: pointer;
}
.attachment-frame-scroll {
  --preview-height: 30rem;
  container-type: inline-size;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 0.5rem;
}
.attachment-frame-svg {
  --preview-height: clamp(30rem, 75vh, 900px);
}
.attachment-frame-spacer {
  position: relative;
  width: calc(100cqw * var(--chart-zoom));
  height: calc(var(--preview-height) * var(--chart-zoom));
  overflow: clip;
}
.attachment-document {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  width: 100cqw;
  height: var(--preview-height);
  border: none;
  transform: scale(var(--chart-zoom));
  transform-origin: top left;
}
.attachment-frame-fit {
  flex: 0 1 auto;
}
.attachment-frame-fit .attachment-frame-spacer {
  --chart-max-height: max(0px, 100cqh - var(--zoom-toolbar-height) - var(--frame-gap) - 2px);
  aspect-ratio: var(--chart-ratio);
  width: calc(min(100cqw, var(--chart-max-height) * var(--chart-ratio)) * var(--chart-zoom));
  height: auto;
}
.attachment-frame-fit .attachment-document {
  width: 100%;
  height: 100%;
  transform: none;
}
.viewer-state.error {
  color: var(--error-color);
  background: var(--error-bg);
}
@media (max-width: 600px) {
  .attachment-viewer {
    padding: 1rem;
  }
  .viewer-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }
  .viewer-header h1 {
    font-size: 1.125rem;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .viewer-header p {
    font-size: 0.875rem;
  }
  .viewer-actions {
    gap: 0.375rem;
  }
}
</style>
