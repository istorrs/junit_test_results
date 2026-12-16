<template>
  <div ref="toolbar" class="results-toolbar">
    <div class="toolbar-heading">
      <div class="toolbar-summary"><slot name="summary" /></div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        :aria-expanded="expanded"
        :aria-controls="controlsId"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Hide ' + label : buttonLabel }}
      </Button>
    </div>
    <div
      v-show="expanded"
      :id="controlsId"
      ref="controls"
      class="toolbar-controls"
      @keydown.esc.stop="expanded = false"
    >
      <slot />
    </div>
    <slot name="navigation" />
  </div>
</template>

<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import Button from './Button.vue'

defineProps<{ label: string; buttonLabel: string }>()
const expanded = defineModel<boolean>('expanded', { required: true })
const controlsId = useId()
const toolbar = ref<HTMLElement>()
const controls = ref<HTMLElement>()

watch(expanded, (open) => {
  if (!open && controls.value?.contains(document.activeElement)) {
    toolbar.value?.querySelector<HTMLButtonElement>('.toolbar-heading button')?.focus()
  }
})

const reveal = (target: HTMLElement | undefined) => {
  if (!target || !toolbar.value) return
  const toolbarStyle = getComputedStyle(toolbar.value)
  const inset = (parseFloat(toolbarStyle.top) || 0) + toolbar.value.offsetHeight
  const targetTop = target.getBoundingClientRect().top
  if (targetTop < inset || targetTop > window.innerHeight - 120) {
    window.scrollBy(0, targetTop - inset - 8)
  }
}

defineExpose({ reveal })
</script>

<style scoped>
.results-toolbar {
  position: sticky;
  top: var(--dashboard-nav-height, 0px);
  z-index: 5;
  display: grid;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.625rem 0.75rem;
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 0.5rem;
  box-shadow: 0 2px 5px rgb(0 0 0 / 12%);
}

.toolbar-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.toolbar-summary {
  display: grid;
  gap: 0.125rem;
  min-width: 0;
  font-size: 0.875rem;
  color: var(--text-primary);
}

.toolbar-summary :slotted(span) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toolbar-heading button {
  flex-shrink: 0;
  min-height: 2rem;
}

.toolbar-controls {
  max-height: 48dvh;
  overflow-y: auto;
  padding: 0.25rem;
  overscroll-behavior: contain;
}
</style>
