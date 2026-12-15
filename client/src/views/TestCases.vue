<template>
  <div class="test-cases list-page">
    <div class="page-header">
      <h1>Test Cases</h1>
      <div class="header-actions">
        <Button :loading="casesLoading" variant="secondary" @click="loadData()"> Refresh </Button>
        <Button @click="$router.push('/runs')"> View Test Runs </Button>
      </div>
    </div>

    <div v-if="activeRunId" class="run-context" role="status">
      <span class="run-reference"
        >Viewing test run <code>{{ activeRunId }}</code></span
      >
      <Button variant="secondary" size="sm" @click="clearRunFilter">Show all test cases</Button>
    </div>

    <div v-if="loadError" class="load-error" role="alert">
      <span>{{ loadError }}</span>
      <Button size="sm" variant="secondary" @click="loadData(1)">Try again</Button>
    </div>

    <DataTable
      :columns="columns"
      :data="store.cases"
      :loading="casesLoading"
      :paginate="false"
      :manual-sort="true"
      scroll-rows
      :filters-active="hasActiveFilters"
      :sort-key="sortBy"
      :sort-order="sortOrder"
      :row-clickable="true"
      :row-aria-label="getTestCaseRowLabel"
      @row-click="handleRowClick"
      @sort-change="handleSortChange"
    >
      <template #filters>
        <div class="filters-grid">
          <div class="filter-group">
            <label for="cases-search">Search</label>
            <SearchInput
              id="cases-search"
              v-model="searchQuery"
              aria-label="Search test cases"
              placeholder="Search test names..."
            />
          </div>

          <div class="filter-group outcome-filter-group">
            <span class="filter-label">Outcomes</span>
            <OutcomeFilter v-model="outcomeSelection" :options="outcomeOptions" />
          </div>

          <div class="filter-group">
            <label for="cases-suite">Suite</label>
            <select
              id="cases-suite"
              v-model="selectedSuite"
              class="filter-select"
              :disabled="suitesLoading"
            >
              <option value="">{{ suitesLoading ? 'Loading suites…' : 'Any suite' }}</option>
              <option v-for="suite in suites" :key="suite" :value="suite">
                {{ suite }}
              </option>
            </select>
          </div>

          <div class="filter-group">
            <label for="cases-tag">Allure tag</label>
            <select
              id="cases-tag"
              v-model="selectedTag"
              class="filter-select"
              :disabled="tagsLoading"
            >
              <option value="">{{ tagsLoading ? 'Loading tags…' : 'Any tag' }}</option>
              <option v-for="tag in tags" :key="tag" :value="tag">{{ tag }}</option>
            </select>
          </div>

          <label class="flaky-filter">
            <input v-model="flakyOnly" type="checkbox" />
            Flaky tests only
          </label>

          <div class="filter-group align-end">
            <Button v-if="hasActiveFilters" variant="secondary" size="sm" @click="clearFilters">
              Clear Filters
            </Button>
          </div>
        </div>
      </template>

      <template #cell-status="{ row }">
        <span
          :class="['status-badge', 'status-fill', (row as any).status]"
          :data-test-status="normalizeResultStatus((row as any).status || 'unknown')"
        >
          {{ getStatusIcon((row as any).status || '') }} {{ (row as any).status }}
        </span>
      </template>

      <template #cell-name="{ row }">
        <div class="test-name">
          <strong>{{ (row as any).name }}</strong>
          <div
            v-if="(row as TestCase).class_name || (row as TestCase).firmware_tags?.length"
            class="test-meta"
          >
            <span v-if="(row as TestCase).class_name" class="meta-info">{{
              (row as TestCase).class_name
            }}</span>
            <span v-for="tag in (row as TestCase).firmware_tags" :key="tag" class="meta-info">{{
              tag
            }}</span>
          </div>
          <div
            v-if="getCaseReason(row as TestCase)"
            class="reason-preview"
            :data-test-status="normalizeResultStatus((row as TestCase).status)"
          >
            {{ truncateText(getCaseReason(row as TestCase), 100) }}
          </div>
        </div>
      </template>

      <template #cell-time="{ value }">
        <span class="duration">{{ formatDuration(((value as any) || 0) * 1000) }}</span>
      </template>

      <template #cell-timestamp="{ value }">
        <time v-if="value" class="run-date" :datetime="String(value)" :title="String(value)">
          {{ formatDate(String(value)) }}
        </time>
        <span v-else class="run-date unavailable">Unknown</span>
      </template>
    </DataTable>

    <PaginationControls
      :page="pagination.page"
      :limit="pagination.limit"
      :total="pagination.total"
      :pages="Math.max(pagination.pages, 1)"
      @page-change="handlePageChange"
      @limit-change="handleLimitChange"
    />

    <!-- Test Details Modal -->
    <TestDetailsModal
      :open="modalOpen"
      :test-id="selectedTest?.id || ''"
      :test-name="selectedTest?.name || ''"
      :status="selectedTest?.status || 'passed'"
      :duration="selectedTest?.time"
      :error-message="selectedTest?.error_message"
      :skipped-message="selectedTest?.skipped_message"
      :error-type="selectedTest?.error_type"
      :stack-trace="selectedTest?.stack_trace"
      :class-name="selectedTest?.class_name"
      :last-run="selectedTest?.timestamp"
      :ci-metadata="selectedTest?.run_ci_metadata"
      @close="closeModal"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useTestDataStore } from '../stores/testData'
import { apiClient, type Pagination, type TestCase, type TestCaseFilters } from '../api/client'
import { formatDate, formatDuration, getStatusIcon, truncateText } from '../utils/formatters'
import { normalizeResultStatus } from '../utils/statusColors'
import Button from '../components/shared/Button.vue'
import DataTable from '../components/shared/DataTable.vue'
import SearchInput from '../components/shared/SearchInput.vue'
import OutcomeFilter from '../components/shared/OutcomeFilter.vue'
import { useOutcomeFilter } from '../composables/useOutcomeFilter'
import PaginationControls from '../components/shared/PaginationControls.vue'
import TestDetailsModal from '../components/modals/TestDetailsModal.vue'

const route = useRoute()
const router = useRouter()
const store = useTestDataStore()
const activeRunId = computed(() =>
  typeof route.query.run_id === 'string' ? route.query.run_id : ''
)

const searchQuery = ref(typeof route.query.search === 'string' ? route.query.search : '')
const { selection: outcomeSelection, options: outcomeOptions, outcomes } = useOutcomeFilter(false)
const selectedSuite = ref('')
const selectedTag = ref('')
const flakyOnly = ref(route.query.flaky === 'true')
const suites = ref<string[]>([])
const suitesLoading = ref(false)
const tags = ref<string[]>([])
const tagsLoading = ref(false)
const pagination = ref<Pagination>({ page: 1, limit: 50, total: 0, pages: 1 })
const loadError = ref('')
const casesLoading = ref(true)
let caseRequest: AbortController | undefined
let filterTimer: ReturnType<typeof setTimeout> | undefined
let suitesRequestId = 0
let tagsRequestId = 0

// Modal state
const modalOpen = ref(false)
const selectedTest = ref<any>(null)

const sortBy = ref<NonNullable<TestCaseFilters['sort_by']>>('name')
const sortOrder = ref<NonNullable<TestCaseFilters['sort_order']>>('asc')

const columns = [
  { key: 'status', label: 'Status', sortable: true },
  { key: 'name', label: 'Test Name', sortable: true },
  { key: 'time', label: 'Duration', sortable: true },
  { key: 'timestamp', label: 'Run Date', sortable: true },
]

const getTestCaseRowLabel = (row: Record<string, unknown>) =>
  `Open test case ${String(row.name || 'Unnamed Test')}`

const getCaseReason = (test: TestCase): string =>
  test.status === 'skipped'
    ? test.skipped_message || test.error_message || ''
    : test.error_message || ''

const hasActiveFilters = computed(() => {
  return !!(
    searchQuery.value ||
    outcomes.value ||
    selectedSuite.value ||
    selectedTag.value ||
    flakyOnly.value
  )
})

const clearFilters = () => {
  searchQuery.value = ''
  selectedSuite.value = ''
  selectedTag.value = ''
  flakyOnly.value = false
  void router.replace({
    query: {
      ...route.query,
      search: undefined,
      flaky: undefined,
      outcomes: undefined,
      outcome_match: undefined,
    },
    hash: route.hash,
  })
}

const loadTags = async () => {
  const requestId = ++tagsRequestId
  tagsLoading.value = true
  tags.value = []
  try {
    const filters: Pick<TestCaseFilters, 'run_id' | 'job_name'> = {}
    if (typeof route.query.run_id === 'string') filters.run_id = route.query.run_id
    if (store.globalProjectFilter) filters.job_name = store.globalProjectFilter
    const availableTags = await apiClient.getTestCaseLabels('tag', filters)
    if (requestId === tagsRequestId) tags.value = availableTags
  } catch (error) {
    console.error('Failed to load Allure tags:', error)
  } finally {
    if (requestId === tagsRequestId) tagsLoading.value = false
  }
}

const loadSuites = async () => {
  const requestId = ++suitesRequestId
  suitesLoading.value = true
  suites.value = []
  try {
    const filters: Pick<TestCaseFilters, 'run_id' | 'job_name'> = {}
    if (typeof route.query.run_id === 'string') filters.run_id = route.query.run_id
    if (store.globalProjectFilter) filters.job_name = store.globalProjectFilter
    const availableSuites = await apiClient.getTestCaseSuites(filters)
    if (requestId === suitesRequestId) suites.value = availableSuites
  } catch (error) {
    console.error('Failed to load test suites:', error)
  } finally {
    if (requestId === suitesRequestId) suitesLoading.value = false
  }
}

const loadData = async (page = pagination.value.page) => {
  clearTimeout(filterTimer)
  caseRequest?.abort()
  const request = new AbortController()
  caseRequest = request
  casesLoading.value = true
  loadError.value = ''
  try {
    const filters: TestCaseFilters = {
      page,
      limit: pagination.value.limit,
      sort_by: sortBy.value,
      sort_order: sortOrder.value,
    }

    if (typeof route.query.run_id === 'string') filters.run_id = route.query.run_id
    if (searchQuery.value.trim()) filters.search = searchQuery.value.trim()
    if (outcomes.value) filters.outcomes = outcomes.value
    if (selectedSuite.value) filters.class_name = selectedSuite.value
    if (selectedTag.value) filters.tag = selectedTag.value
    if (flakyOnly.value) filters.is_flaky = true

    if (store.globalProjectFilter) {
      filters.job_name = store.globalProjectFilter
    }

    const response = await store.fetchCases(filters, request.signal)
    if (!request.signal.aborted) pagination.value = response.pagination
  } catch (error) {
    if (request.signal.aborted) return
    loadError.value = error instanceof Error ? error.message : 'Failed to load test cases'
    console.error('Failed to load test cases:', error)
  } finally {
    if (caseRequest === request) casesLoading.value = false
  }
}

const handlePageChange = (page: number) => loadData(page)

const handleLimitChange = (limit: number) => {
  pagination.value.limit = limit
  loadData(1)
}

const handleSortChange = (sort: { key: string; order: 'asc' | 'desc' }) => {
  sortBy.value = sort.key as NonNullable<TestCaseFilters['sort_by']>
  sortOrder.value = sort.order
  loadData(1)
}

// Watch for global project filter changes and reload data
watch(
  () => store.globalProjectFilter,
  () => {
    selectedSuite.value = ''
    selectedTag.value = ''
    loadSuites()
    loadTags()
    loadData(1)
  }
)

const handleRowClick = (row: any) => {
  selectedTest.value = row
  modalOpen.value = true
}

const closeModal = () => {
  modalOpen.value = false
}

const clearRunFilter = () => {
  router.push({ query: { ...route.query, run_id: undefined } })
}

watch(
  [activeRunId, () => route.query.search, () => route.query.flaky],
  ([runId, search, flaky], [previousRunId, previousSearch, previousFlaky]) => {
    const runChanged = runId !== previousRunId
    if (runChanged || search !== previousSearch) {
      searchQuery.value = typeof search === 'string' ? search : ''
    }
    if (runChanged || flaky !== previousFlaky) flakyOnly.value = flaky === 'true'
    if (!runChanged) return
    modalOpen.value = false
    selectedSuite.value = ''
    selectedTag.value = ''
    pagination.value.page = 1
    loadSuites()
    loadTags()
  }
)

const invalidateCaseRequest = () => {
  caseRequest?.abort()
  caseRequest = undefined
  casesLoading.value = true
}

watch(activeRunId, invalidateCaseRequest, { flush: 'sync' })
watch([activeRunId, searchQuery, outcomes, selectedSuite, selectedTag, flakyOnly], () => {
  invalidateCaseRequest()
  clearTimeout(filterTimer)
  filterTimer = setTimeout(() => loadData(1), 300)
})

onMounted(() => {
  loadSuites()
  loadTags()
  loadData(1)
})

onUnmounted(() => {
  clearTimeout(filterTimer)
  caseRequest?.abort()
})
</script>

<style scoped>
.test-cases {
  padding: 2rem;
  max-width: 1400px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 2rem;
}

.run-context {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-color);
  border-radius: 0.5rem;
  background: var(--bg-secondary);
  color: var(--text-primary);
}

.run-context code {
  overflow-wrap: anywhere;
  font-size: 0.875rem;
}

h1 {
  font-size: 2rem;
  font-weight: 700;
  color: var(--text-primary);
  margin: 0;
}

.header-actions {
  display: flex;
  gap: 1rem;
}

.load-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
  padding: 0.75rem 1rem;
  color: var(--error-color);
  background: var(--error-bg);
  border-radius: 0.5rem;
}

.filters-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 1rem;
  align-items: end;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.filter-group.align-end {
  align-items: flex-end;
}

.flaky-filter {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.25rem;
  color: var(--text-primary);
  font-size: 0.875rem;
  font-weight: 500;
}

.filter-group label,
.filter-label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-primary);
}

.filter-select {
  padding: 0.5rem;
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  font-size: 0.875rem;
  transition: all 0.15s;
}

.filter-select:focus {
  outline: none;
  border-color: var(--primary-color);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.75rem;
  border-radius: 0.375rem;
  font-size: 0.875rem;
  font-weight: 600;
  text-transform: capitalize;
}

@media (max-width: 768px), (max-height: 650px) {
  .test-cases {
    padding: 0.5rem;
  }

  .page-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 0.25rem;
    margin-bottom: 0.5rem;
  }

  h1 {
    font-size: 1.375rem;
  }

  .header-actions {
    width: 100%;
    gap: 0.375rem;
    flex-wrap: wrap;
  }

  .run-context {
    gap: 0.375rem;
    margin-bottom: 0.5rem;
    padding: 0.375rem 0.5rem;
    font-size: 0.875rem;
  }

  .run-reference {
    min-width: 0;
    flex: 1 1 7rem;
  }

  .run-context code {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filters-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .filter-group {
    min-width: 0;
  }

  .outcome-filter-group {
    grid-column: 1 / -1;
  }

  .filter-group:first-child {
    grid-column: 1 / -1;
  }
}

.test-name strong {
  display: block;
  color: var(--text-primary);
  margin-bottom: 0.25rem;
}

.test-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.meta-info {
  font-size: 0.75rem;
  color: var(--text-secondary);
  padding: 0.125rem 0.5rem;
  background: var(--bg-hover);
  border-radius: 0.25rem;
}

.meta-info.suite {
  background: var(--info-bg);
  color: var(--info-color);
}

.reason-preview {
  margin-top: 0.5rem;
  padding: 0.5rem;
  background: var(--test-status-bg);
  border-left: 3px solid var(--test-status-color);
  border-radius: 0.25rem;
  font-size: 0.75rem;
  color: var(--test-status-color);
  font-family: monospace;
}

.duration {
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.run-date {
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.run-date.unavailable {
  font-style: italic;
}

@media (min-width: 650px) and (max-height: 650px) {
  .page-header {
    align-items: center;
    flex-direction: row;
    gap: 0.75rem;
  }

  .header-actions {
    width: auto;
    justify-content: flex-end;
  }

  .run-context {
    margin-bottom: 0.25rem;
    padding-block: 0.25rem;
  }

  .run-context code {
    display: inline;
  }
}
</style>
