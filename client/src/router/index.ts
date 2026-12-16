import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'dashboard',
    component: () => import('../views/Dashboard.vue'),
    meta: { title: 'Dashboard' },
  },
  {
    path: '/runs',
    name: 'test-runs',
    component: () => import('../views/TestRuns.vue'),
    meta: { title: 'Test Runs', scrollRows: true },
  },
  {
    path: '/cases',
    name: 'test-cases',
    component: () => import('../views/TestCases.vue'),
    meta: { title: 'Test Cases', scrollRows: true },
  },
  {
    path: '/attachments/:id',
    name: 'attachment-viewer',
    component: () => import('../views/AttachmentViewer.vue'),
    meta: { title: 'Attachment' },
  },
  {
    path: '/upload',
    name: 'upload',
    component: () => import('../views/Upload.vue'),
    meta: { title: 'Upload Results' },
  },
  // Tier 2 Routes
  {
    path: '/releases',
    name: 'releases',
    component: () => import('../views/Releases.vue'),
    meta: { title: 'Release Comparison' },
  },
  {
    path: '/compare',
    name: 'compare',
    component: () => import('../views/Compare.vue'),
    meta: { title: 'Compare Test Runs' },
  },
  {
    path: '/performance',
    name: 'performance',
    component: () => import('../views/Performance.vue'),
    meta: { title: 'Performance Trends' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    redirect: '/',
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

const routeReloadKey = 'junit-route-reload'
const chunkLoadError =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i

router.onError((error, to) => {
  if (import.meta.env.PROD && navigator.onLine && chunkLoadError.test(error.message)) {
    const destination = new URL(router.resolve(to).href, window.location.href)
    // One attempt per destination prevents reload loops if the server is unavailable.
    if (sessionStorage.getItem(routeReloadKey) !== destination.href) {
      sessionStorage.setItem(routeReloadKey, destination.href)
      const current = new URL(window.location.href)
      if (destination.pathname === current.pathname && destination.search === current.search) {
        window.location.reload()
      } else {
        window.location.assign(destination.href)
      }
      return
    }
  }
  console.error('Failed to open dashboard page:', error)
})

router.afterEach((to, _from, failure) => {
  if (!failure && import.meta.env.PROD) {
    const destination = new URL(router.resolve(to).href, window.location.href)
    if (sessionStorage.getItem(routeReloadKey) === destination.href) {
      sessionStorage.removeItem(routeReloadKey)
    }
  }
})

// Update document title on route change
router.beforeEach((to, _from, next) => {
  const title = to.meta.title as string
  if (title) {
    document.title = `${title} - Test Results Viewer`
  }
  next()
})

export default router
