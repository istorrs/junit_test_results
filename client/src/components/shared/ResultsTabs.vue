<template>
  <div class="results-tabs" role="tablist" :aria-label="label">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      type="button"
      role="tab"
      :aria-selected="activeTab === tab.id"
      :tabindex="activeTab === tab.id ? 0 : -1"
      @click="activeTab = tab.id"
      @keydown="moveTab($event, tab.id)"
    >
      {{ tab.label }}
    </button>
  </div>
  <label class="results-select">
    {{ label }}
    <select v-model="activeTab">
      <option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{ tab.label }}</option>
    </select>
  </label>
</template>

<script setup lang="ts">
const props = defineProps<{ tabs: { id: string; label: string }[]; label: string }>()
const activeTab = defineModel<string>({ required: true })

const moveTab = (event: KeyboardEvent, id: string) => {
  const index = props.tabs.findIndex((tab) => tab.id === id)
  const count = props.tabs.length
  const destinations: Record<string, number> = {
    ArrowLeft: (index + count - 1) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1,
  }
  const next = destinations[event.key]
  if (next === undefined || !props.tabs[next]) return
  event.preventDefault()
  activeTab.value = props.tabs[next].id
  const tablist = (event.currentTarget as HTMLButtonElement).parentElement
  tablist?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
}
</script>

<style scoped>
.results-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.results-tabs button {
  padding: 0.375rem 0.625rem;
  border: 1px solid transparent;
  border-radius: 0.375rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.results-tabs button[aria-selected='true'] {
  background: var(--primary-bg);
  border-color: var(--border-color);
  color: var(--text-primary);
}

.results-select {
  display: none;
}

@media (max-width: 768px) {
  .results-tabs {
    display: none;
  }

  .results-select {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.375rem;
    font-size: 0.8125rem;
  }

  .results-select select {
    flex: 1;
    min-width: 0;
    min-height: 2rem;
    padding: 0.25rem;
    color: var(--text-primary);
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    border-radius: 0.375rem;
  }
}
</style>
