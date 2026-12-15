import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import TestDetailsModal from '../TestDetailsModal.vue'
import { apiClient } from '../../../api/client'

// Mock the API client
vi.mock('../../../api/client', () => ({
  apiClient: {
    getTestCase: vi.fn(),
    getTestHistory: vi.fn(),
    getTestFlakiness: vi.fn(),
  },
}))

// Mock Modal component
vi.mock('../../shared/Modal.vue', () => ({
  default: {
    name: 'Modal',
    template:
      '<div v-if="open" class="mock-modal"><slot name="header"></slot><slot name="before-body"></slot><slot></slot></div>',
    props: ['open', 'size'],
    emits: ['close'],
  },
}))

// Mock sub-components
vi.mock('../../shared/FlakinessIndicator.vue', () => ({
  default: {
    name: 'FlakinessIndicator',
    template: '<div class="mock-flakiness-indicator"></div>',
    props: ['passRate', 'totalRuns'],
  },
}))

vi.mock('../../shared/ErrorStackTrace.vue', () => ({
  default: {
    name: 'ErrorStackTrace',
    template: '<div class="mock-stack-trace"></div>',
    props: ['stackTrace', 'language'],
  },
}))

vi.mock('../../charts/HistoryChart.vue', () => ({
  default: {
    name: 'HistoryChart',
    template: '<div class="mock-history-chart"></div>',
    props: ['data', 'height'],
  },
}))

describe('TestDetailsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(apiClient.getTestCase).mockResolvedValue(null as never)
    vi.mocked(apiClient.getTestHistory).mockResolvedValue({ runs: [] })
    vi.mocked(apiClient.getTestFlakiness).mockResolvedValue(null as never)
  })

  const defaultProps = {
    open: true,
    testId: 'test-123',
    testName: 'testAddition',
    className: 'com.example.CalculatorTest',
    status: 'passed' as const,
    duration: 1.5,
    errorMessage: undefined,
    errorType: undefined,
    stackTrace: undefined,
  }

  it('renders modal when open', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })
    expect(wrapper.find('.mock-modal').exists()).toBe(true)
  })

  it('does not render when closed', () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        open: false,
      },
    })
    // Component uses v-if, so nothing is rendered
    expect(wrapper.text()).toBe('')
  })

  it('displays test name and class name in header', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })
    expect(wrapper.text()).toContain('testAddition')
    expect(wrapper.text()).toContain('com.example.CalculatorTest')
  })

  it('displays status badge with correct class', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })
    const badge = wrapper.find('.badge')
    expect(badge.exists()).toBe(true)
    expect(badge.classes()).toContain('status-passed')
    expect(badge.text()).toBe('passed')
  })

  it('renders all four tabs', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })
    const tabs = wrapper.findAll('.tab-button')
    expect(tabs).toHaveLength(4)
    expect(tabs[0].text()).toBe('Overview')
    expect(tabs[1].text()).toBe('Failure Details')
    expect(tabs[2].text()).toBe('History')
    expect(tabs[3].text()).toBe('Metadata')
  })

  it('renders tab navigation', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })

    const tabs = wrapper.findAll('.tab-button')
    expect(tabs.length).toBe(4)
  })

  it('displays error details for failed tests', async () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        status: 'failed',
        errorMessage: 'Expected 5 but was 3',
        errorType: 'AssertionError',
        stackTrace: 'at com.example.Test.method(Test.java:42)',
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('AssertionError')
    expect(wrapper.text()).toContain('Expected 5 but was 3')
  })

  it('shows a skipped reason as skipped rather than failure information', async () => {
    vi.mocked(apiClient.getTestCase).mockResolvedValue({
      id: 'test-123',
      status: 'skipped',
      skipped_message: 'Not supported on this platform',
    } as never)
    const wrapper = mount(TestDetailsModal, {
      props: { ...defaultProps, status: 'skipped' },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('Skip Details')
    expect(wrapper.text()).toContain('Skip Reason')
    expect(wrapper.text()).toContain('Not supported on this platform')
    expect(wrapper.find('.result-message-box').attributes('data-test-status')).toBe('skipped')
    expect(wrapper.text()).not.toContain('Error Information')
  })

  it('shows an Allure skip message without error styling', async () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        status: 'skipped',
        errorMessage: 'Disabled by configuration',
      },
    })
    await flushPromises()

    expect(wrapper.find('.result-message-box').text()).toContain('Disabled by configuration')
    expect(wrapper.find('.result-message-box').attributes('data-test-status')).toBe('skipped')
  })

  it('displays "No failure details" for passed tests', async () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })

    const tabs = wrapper.findAll('.tab-button')
    await tabs[1].trigger('click') // Click Failure Details tab
    await flushPromises()

    expect(wrapper.text()).toContain('No failure details')
  })

  it('displays duration when provided', async () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        duration: 2.5,
      },
    })
    await flushPromises()

    // Duration should be displayed
    expect(wrapper.text()).toContain('Duration')
  })

  it('displays N/A for missing duration', async () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        duration: undefined,
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('N/A')
  })

  it('emits close event when close is triggered', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })

    wrapper.vm.handleClose()

    expect(wrapper.emitted('close')).toBeTruthy()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('handles API errors gracefully', async () => {
    vi.mocked(apiClient.getTestCase).mockRejectedValue(new Error('API Error'))
    vi.mocked(apiClient.getTestHistory).mockRejectedValue(new Error('API Error'))
    vi.mocked(apiClient.getTestFlakiness).mockRejectedValue(new Error('API Error'))

    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })

    await flushPromises()

    expect(wrapper.get('.error-message').text()).toBe('Failed to load test details')
  })

  it('escapes HTML in captured system output', async () => {
    vi.mocked(apiClient.getTestCase).mockResolvedValue({
      id: 'test-123',
      name: 'testAddition',
      status: 'passed',
      time: 1.5,
      system_out: '<img src=x onerror="alert(1)">',
    })

    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })
    await flushPromises()

    const outputTab = wrapper.findAll('.tab-button').find((tab) => tab.text() === 'System Output')
    expect(outputTab).toBeDefined()
    await outputTab!.trigger('click')

    const output = wrapper.find('.ansi-output')
    expect(output.find('img').exists()).toBe(false)
    expect(output.html()).toContain('&lt;img')
  })

  it('displays test information', () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        duration: 1.5,
      },
    })

    expect(wrapper.text()).toContain('testAddition')
    expect(wrapper.text()).toContain('com.example.CalculatorTest')
  })

  it('uses xl modal size', () => {
    const wrapper = mount(TestDetailsModal, {
      props: defaultProps,
    })

    // Check that Modal component receives size="xl"
    const modal = wrapper.findComponent({ name: 'Modal' })
    expect(modal.props('size')).toBe('xl')
  })

  it('handles test with "Unknown suite" when className is missing', () => {
    const wrapper = mount(TestDetailsModal, {
      props: {
        ...defaultProps,
        className: undefined,
      },
    })

    expect(wrapper.text()).toContain('Unknown suite')
  })
})
