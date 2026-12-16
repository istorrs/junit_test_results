<template>
  <div ref="control" class="outcome-filter" @keydown.esc="closeOnEscape">
    <button
      ref="trigger"
      type="button"
      class="outcome-trigger"
      :aria-label="`Outcomes: ${summary}`"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="open = !open"
    >
      <span>{{ summary }}</span>
      <span aria-hidden="true">▾</span>
    </button>
    <div v-show="open" :id="panelId" class="outcome-panel">
      <p v-if="allowAll" class="outcome-hint">A run matches when it contains these outcomes.</p>
      <fieldset>
        <legend>Outcomes</legend>
        <label v-for="option in options" :key="option.value">
          <input
            type="checkbox"
            :checked="selection.outcomes.includes(option.value)"
            :disabled="selection.noPasses && option.value === 'passed'"
            @change="toggle(option.value, ($event.target as HTMLInputElement).checked)"
          />
          {{ option.label }}
        </label>
      </fieldset>

      <fieldset v-if="allowAll">
        <legend>Match selected outcomes</legend>
        <label>
          <input
            type="radio"
            :name="panelId"
            :checked="selection.match === 'any'"
            @change="selection = { ...selection, match: 'any' }"
          />
          At least one (OR)
        </label>
        <label>
          <input
            type="radio"
            :name="panelId"
            :checked="selection.match === 'all'"
            @change="selection = { ...selection, match: 'all' }"
          />
          Every selected outcome (AND)
        </label>
      </fieldset>
      <fieldset v-if="allowAll">
        <legend>Run restriction</legend>
        <label>
          <input
            type="checkbox"
            :checked="selection.noPasses"
            :aria-describedby="`${panelId}-no-passes-help`"
            @change="updateNoPasses(($event.target as HTMLInputElement).checked)"
          />
          No tests passed
        </label>
        <p :id="`${panelId}-no-passes-help`" class="outcome-hint">
          Every test failed, errored, or was skipped. Empty runs are excluded.
        </p>
      </fieldset>
      <div class="outcome-actions">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          :disabled="!selection.outcomes.length && selection.match === 'any' && !selection.noPasses"
          @click="selection = { outcomes: [], match: 'any' }"
        >
          Clear outcomes
        </Button>
        <Button type="button" size="sm" @click="close()">Done</Button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import Button from './Button.vue'
import type { OutcomeSelection, outcomeOptions } from '../../composables/useOutcomeFilter'

const props = defineProps<{
  options: ReadonlyArray<(typeof outcomeOptions)[number]>
  allowAll?: boolean
}>()
const selection = defineModel<OutcomeSelection>({ required: true })
const panelId = useId()
const open = ref(false)
const control = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()

const summary = computed(() => {
  const labels = props.options
    .filter(({ value }) => selection.value.outcomes.includes(value))
    .map(({ label }) => label)
  const selected = labels.join(selection.value.match === 'all' ? ' AND ' : ' OR ')
  if (selection.value.noPasses) {
    return selected ? `No tests passed · ${selected}` : 'No tests passed'
  }
  return selected || 'Any outcome'
})

const updateNoPasses = (noPasses: boolean) => {
  selection.value = {
    ...selection.value,
    noPasses,
    outcomes: selection.value.outcomes.filter((outcome) => !noPasses || outcome !== 'passed'),
  }
}

const toggle = (outcome: OutcomeSelection['outcomes'][number], checked: boolean) => {
  const selected = new Set(selection.value.outcomes)
  if (checked) selected.add(outcome)
  else selected.delete(outcome)
  selection.value = {
    ...selection.value,
    outcomes: props.options.map(({ value }) => value).filter((value) => selected.has(value)),
  }
}

const close = () => {
  open.value = false
  trigger.value?.focus()
}

const closeOnEscape = (event: KeyboardEvent) => {
  if (!open.value) return
  event.stopPropagation()
  close()
}

const closeOutside = (event: PointerEvent) => {
  if (open.value && event.target instanceof Node && !control.value?.contains(event.target)) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('pointerdown', closeOutside))
onUnmounted(() => document.removeEventListener('pointerdown', closeOutside))
</script>

<style scoped>
.outcome-filter {
  position: relative;
  min-width: 0;
}

.outcome-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  padding: 0.5rem;
  text-align: left;
  color: var(--text-primary);
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  cursor: pointer;
}

.outcome-trigger span:first-child {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.outcome-panel {
  position: absolute;
  z-index: 3;
  inset-inline-start: 0;
  top: calc(100% + 0.25rem);
  width: max(100%, 16rem);
  padding: 0.625rem;
  color: var(--text-primary);
  background: var(--bg-primary);
  border: 1px solid var(--border-color);
  border-radius: 0.5rem;
  box-shadow: 0 0.5rem 1rem rgb(0 0 0 / 20%);
}

fieldset {
  margin: 0;
  padding: 0;
  min-width: 0;
  border: 0;
}

.outcome-hint {
  margin: 0 0 0.5rem;
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

fieldset + fieldset {
  margin-top: 0.5rem;
  padding-top: 0.25rem;
  border-top: 1px solid var(--border-color);
}

legend {
  font-size: 0.8125rem;
  font-weight: 600;
}

fieldset label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2rem;
  font-size: 0.875rem;
  cursor: pointer;
}

.outcome-actions {
  display: flex;
  justify-content: space-between;
  gap: 0.375rem;
  margin-top: 0.5rem;
}

@media (max-width: 768px), (max-height: 650px) {
  .outcome-panel {
    position: static;
    width: 100%;
    margin-top: 0.25rem;
    box-shadow: none;
  }
}
</style>
