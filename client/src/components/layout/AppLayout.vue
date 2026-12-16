<template>
  <div
    class="app-layout"
    :class="{ 'app-layout-list': route.meta.scrollRows }"
    :style="{ '--dashboard-nav-height': `${navHeight}px` }"
  >
    <nav ref="navbar" class="navbar" aria-label="Main navigation" @keydown.esc="closeMenu(true)">
      <div class="navbar-content">
        <div class="logo">
          <h2>Test Results Viewer</h2>
        </div>

        <div class="project-filter">
          <label for="global-project-filter" class="filter-label">Project:</label>
          <select
            id="global-project-filter"
            v-model="store.globalProjectFilter"
            class="project-select"
            @change="handleProjectChange"
          >
            <option value="">All Projects</option>
            <option v-for="project in store.availableProjects" :key="project" :value="project">
              {{ project }}
            </option>
          </select>
        </div>

        <button
          ref="menuButton"
          type="button"
          class="nav-menu-button"
          aria-controls="dashboard-destinations"
          :aria-expanded="menuOpen"
          @click="menuOpen = !menuOpen"
        >
          Menu
        </button>
        <div
          id="dashboard-destinations"
          class="nav-links"
          :class="{ 'nav-links-open': menuOpen }"
          @click="closeMenu(true)"
        >
          <router-link to="/" class="nav-link">Dashboard</router-link>
          <router-link to="/runs" class="nav-link">Test Runs</router-link>
          <router-link to="/cases" class="nav-link">Test Cases</router-link>
          <router-link to="/upload" class="nav-link">Upload</router-link>
          <div class="nav-separator"></div>
          <router-link to="/releases" class="nav-link">Releases</router-link>
          <router-link to="/compare" class="nav-link">Compare</router-link>
          <router-link to="/performance" class="nav-link">Performance</router-link>
        </div>
        <button
          type="button"
          class="theme-toggle"
          :aria-label="`Switch to ${currentTheme === 'light' ? 'dark' : 'light'} mode`"
          :title="`Switch to ${currentTheme === 'light' ? 'dark' : 'light'} mode`"
          @click="toggleTheme"
        >
          <span v-if="currentTheme === 'light'" aria-hidden="true">🌙</span>
          <span v-else aria-hidden="true">☀️</span>
        </button>
      </div>
    </nav>

    <main class="main-content" @click.capture="closeMenu()">
      <router-view />
    </main>

    <footer class="app-footer">
      <div class="footer-content">
        <span class="version-info">
          <span class="env-badge" :class="isDev ? 'env-dev' : 'env-prod'">
            {{ isDev ? 'DEV' : 'PROD' }}
          </span>
          <span class="separator">•</span>
          <span class="git-info">{{ gitBranch }}@{{ gitCommit }}</span>
        </span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useTheme } from '../../composables/useTheme'
import { useTestDataStore } from '../../stores/testData'

const { currentTheme, toggleTheme, initTheme } = useTheme()
const store = useTestDataStore()
const route = useRoute()
const navbar = ref<HTMLElement>()
const menuButton = ref<HTMLButtonElement>()
const menuOpen = ref(false)
const navHeight = ref(0)
let navObserver: ResizeObserver | undefined

const closeMenu = (restoreFocus = false) => {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (restoreFocus) menuButton.value?.focus()
}

watch(
  () => route.path,
  () => closeMenu()
)

const isDev = computed(() => import.meta.env.DEV)
const gitBranch = __GIT_BRANCH__
const gitCommit = __GIT_COMMIT__

const handleProjectChange = () => {
  // The v-model binding automatically updates store.globalProjectFilter
  // Pages will react to this change through watchers
}

onMounted(() => {
  if (navbar.value) {
    const measureNav = () => {
      navHeight.value = navbar.value?.getBoundingClientRect().height ?? 0
    }
    measureNav()
    navObserver = new ResizeObserver(measureNav)
    navObserver.observe(navbar.value)
  }
  initTheme()
  store.fetchProjects().catch((error) => {
    console.error('Failed to load projects:', error)
  })
})

onUnmounted(() => navObserver?.disconnect())
</script>

<style scoped>
.app-layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-secondary);
}

.navbar {
  background: var(--bg-primary);
  border-bottom: 1px solid var(--border-color);
  box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1);
  position: sticky;
  top: 0;
  z-index: 100;
}

.navbar-content {
  max-width: 1400px;
  margin: 0 auto;
  padding: 1rem 2rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.logo h2 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--text-primary);
}

.project-filter {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.filter-label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-secondary);
}

.project-select {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  background: var(--bg-primary);
  color: var(--text-primary);
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.2s;
  min-width: 200px;
}

.project-select:hover {
  border-color: var(--primary-color);
}

.project-select:focus {
  outline: none;
  border-color: var(--primary-color);
  box-shadow: 0 0 0 3px var(--primary-bg);
}

.nav-links {
  display: flex;
  gap: 1rem;
  align-items: center;
}

.nav-separator {
  width: 1px;
  height: 1.5rem;
  background: var(--border-color);
  margin: 0 0.5rem;
}

.nav-link {
  text-decoration: none;
  color: var(--text-secondary);
  font-weight: 500;
  padding: 0.5rem 1rem;
  border-radius: 0.375rem;
  transition: all 0.2s;
}

.nav-link:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}

.nav-link.router-link-active {
  color: var(--primary-color);
  background: var(--primary-bg);
}

.nav-menu-button {
  display: none;
}

.theme-toggle {
  flex-shrink: 0;
  padding: 0.5rem;
  background: transparent;
  border: 1px solid var(--border-color);
  border-radius: 0.375rem;
  cursor: pointer;
  font-size: 1.25rem;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
}

.theme-toggle:hover {
  background: var(--bg-hover);
  border-color: var(--primary-color);
}

.main-content {
  flex: 1;
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
}

.app-layout-list {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
}

.app-layout-list .main-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.app-layout-list .main-content :deep(.list-page) {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  width: 100%;
}

.app-layout-list > :is(.navbar, .app-footer) {
  flex-shrink: 0;
}

.app-footer {
  background: var(--bg-primary);
  border-top: 1px solid var(--border-color);
  padding: 0.75rem 2rem;
}

.footer-content {
  max-width: 1400px;
  margin: 0 auto;
  display: flex;
  justify-content: center;
  align-items: center;
}

.version-info {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.75rem;
  color: var(--text-secondary);
  font-family: monospace;
}

.env-badge {
  padding: 0.125rem 0.375rem;
  border-radius: 0.25rem;
  font-weight: 600;
  font-size: 0.625rem;
  letter-spacing: 0.05em;
}

.env-dev {
  background: var(--warning-bg);
  color: var(--warning-color);
}

.env-prod {
  background: var(--success-bg);
  color: var(--success-color);
}

.separator {
  color: var(--border-color);
}

.git-info {
  font-size: 0.75rem;
}

/* Mobile Responsive Styles */
@media (max-width: 1200px) {
  .navbar-content {
    flex-wrap: wrap;
    gap: 1rem;
  }

  .nav-links {
    order: 3;
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }

  .nav-links::-webkit-scrollbar {
    display: none;
  }
}

@media (max-width: 1024px) {
  .navbar-content {
    padding: 1rem;
  }

  .main-content {
    padding: 0 0.5rem;
  }

  .app-footer {
    padding: 0.75rem 1rem;
  }
}

@media (max-width: 768px) {
  .navbar-content {
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .logo h2 {
    font-size: 1.25rem;
  }

  .project-filter {
    order: 2;
    width: 100%;
  }

  .filter-label {
    flex-shrink: 0;
  }

  .project-select {
    flex: 1;
    min-width: 0;
  }

  .nav-links {
    display: none;
    position: absolute;
    top: 100%;
    inset-inline: 0;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.5rem 0.75rem;
    max-height: 65dvh;
    overflow: auto;
    background: var(--bg-primary);
    border-bottom: 1px solid var(--border-color);
    box-shadow: 0 0.5rem 1rem rgb(0 0 0 / 20%);
  }

  .nav-links-open {
    display: grid;
  }

  .nav-menu-button {
    display: inline-flex;
    align-items: center;
    margin-inline-start: auto;
    min-height: 2.25rem;
    padding: 0.375rem 0.625rem;
    color: var(--text-primary);
    background: var(--bg-secondary);
    border: 1px solid var(--border-color);
    border-radius: 0.375rem;
    cursor: pointer;
  }

  .nav-link {
    white-space: nowrap;
    padding: 0.5rem 0.75rem;
    font-size: 0.875rem;
  }

  .nav-separator {
    display: none;
  }

  .theme-toggle {
    order: 1;
    width: 2.25rem;
    height: 2.25rem;
    font-size: 1.1rem;
  }

  .version-info {
    font-size: 0.625rem;
    flex-wrap: wrap;
    justify-content: center;
  }

  .git-info {
    font-size: 0.625rem;
  }
}

@media (max-width: 480px) {
  .logo h2 {
    font-size: 1.1rem;
  }

  .navbar-content {
    padding: 0.75rem;
  }

  .nav-link {
    padding: 0.5rem;
    font-size: 0.813rem;
  }

  .main-content {
    padding: 0;
  }

  .app-footer {
    padding: 0.5rem;
  }
}

@media (max-height: 500px) {
  .app-layout-list .navbar-content {
    padding-block: 0.375rem;
    gap: 0.375rem;
  }

  .app-layout-list .app-footer {
    display: none;
  }
}
</style>
