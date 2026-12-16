import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

export const outcomeOptions = [
  { value: 'passed', label: 'Passed' },
  { value: 'failed', label: 'Failed' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'error', label: 'Error' },
  { value: 'unknown', label: 'Unknown' },
] as const

type Outcome = (typeof outcomeOptions)[number]['value']

export interface OutcomeSelection {
  outcomes: Outcome[]
  match: 'any' | 'all'
  noPasses?: boolean
}

export const useOutcomeFilter = (allowAll: boolean) => {
  const route = useRoute()
  const router = useRouter()
  const options = allowAll
    ? outcomeOptions.filter(({ value }) => value !== 'unknown')
    : outcomeOptions

  const selection = computed<OutcomeSelection>({
    get: (): OutcomeSelection => {
      const raw = typeof route.query.outcomes === 'string' ? route.query.outcomes.split(',') : []
      const noPasses = allowAll && route.query.no_passes === 'true'
      return {
        outcomes: options
          .map(({ value }) => value)
          .filter((value) => raw.includes(value) && !(noPasses && value === 'passed')),
        match: allowAll && route.query.outcome_match === 'all' ? 'all' : 'any',
        noPasses,
      }
    },
    set: ({ outcomes, match, noPasses }) => {
      void router.replace({
        query: {
          ...route.query,
          outcomes: outcomes.length ? outcomes.join(',') : undefined,
          outcome_match: allowAll && match === 'all' ? 'all' : undefined,
          ...(allowAll && { no_passes: noPasses ? 'true' : undefined }),
        },
        hash: route.hash,
      })
    },
  })
  const outcomes = computed(() => selection.value.outcomes.join(','))
  const match = computed(() => selection.value.match)
  const noPasses = computed(() => Boolean(selection.value.noPasses))
  const clear = () => {
    selection.value = { outcomes: [], match: 'any' }
  }

  return { selection, options, outcomes, match, noPasses, clear }
}
