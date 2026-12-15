import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { apiClient, type TestCasesResponse } from '../api/client'
import TestCases from './TestCases.vue'

const deferred = () => {
  let resolve!: (response: TestCasesResponse) => void
  const promise = new Promise<TestCasesResponse>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const response = (name: string, total: number): TestCasesResponse => ({
  cases: [{ id: name, name, time: 1, status: 'passed' }],
  pagination: { page: 1, limit: 50, total, pages: Math.ceil(total / 50) },
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('shows loading for the destination run and ignores older rows and pagination after results arrive', async () => {
  vi.useFakeTimers()
  const firstRun = deferred()
  const nextRun = deferred()
  const allCases = deferred()
  const getCases = vi
    .spyOn(apiClient, 'getTestCases')
    .mockReturnValueOnce(firstRun.promise)
    .mockReturnValueOnce(nextRun.promise)
    .mockReturnValueOnce(allCases.promise)
  vi.spyOn(apiClient, 'getTestCaseSuites').mockResolvedValue([])
  vi.spyOn(apiClient, 'getTestCaseLabels').mockResolvedValue([])
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/cases', component: TestCases }],
  })
  await router.push('/cases?run_id=from')
  const wrapper = mount(TestCases, {
    global: { plugins: [router, createPinia()], stubs: { TestDetailsModal: true } },
  })

  try {
    expect(wrapper.find('.loading-cell').exists()).toBe(true)
    await router.push('/cases?run_id=destination')
    await vi.advanceTimersByTimeAsync(300)
    expect(getCases.mock.calls[0]?.[1]?.aborted).toBe(true)
    expect(getCases.mock.calls[1]?.[0]?.run_id).toBe('destination')
    expect(wrapper.find('.loading-cell').exists()).toBe(true)

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Show all test cases')!
      .trigger('click')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(300)
    expect(getCases.mock.calls[1]?.[1]?.aborted).toBe(true)
    expect(getCases.mock.calls[2]?.[0]?.run_id).toBeUndefined()
    expect(wrapper.find('.loading-cell').exists()).toBe(true)

    allCases.resolve(response('All cases result', 92))
    await flushPromises()
    expect(wrapper.text()).toContain('All cases result')
    expect(wrapper.text()).toContain('Showing 1–50 of 92')
    expect(wrapper.find('.loading-cell').exists()).toBe(false)

    nextRun.resolve(response('Stale destination result', 8))
    firstRun.resolve(response('Stale origin result', 73))
    await flushPromises()
    expect(wrapper.text()).toContain('All cases result')
    expect(wrapper.text()).toContain('Showing 1–50 of 92')
    expect(wrapper.text()).not.toContain('Stale')
    expect(wrapper.find('.run-context').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})
