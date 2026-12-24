import { createRouter, createWebHistory } from 'vue-router'
import { isFeatureEnabled } from './config/features.js'
import { ensureAuth, isAdmin, isLoggedIn, isSuperAdmin, refreshUser } from './lib/auth.js'
import HomeView from './views/HomeView.vue'

// Route-level code splitting: only the home view ships in the initial bundle.
// Dashboard, auth, figure (video player) and offline views load on demand.
const AuthFailureView = () => import('./views/AuthFailureView.vue')
const AuthRecoveryView = () => import('./views/AuthRecoveryView.vue')
const AuthSuccessView = () => import('./views/AuthSuccessView.vue')
const AuthView = () => import('./views/AuthView.vue')
const DanzaView = () => import('./views/DanzaView.vue')
const DashboardView = () => import('./views/DashboardView.vue')
const FiguraView = () => import('./views/FiguraView.vue')
const OfflineView = () => import('./views/OfflineView.vue')

const contentRequiresAuth = !isFeatureEnabled('publicContent')

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    {
      path: '/offline',
      name: 'offline',
      component: OfflineView,
      meta: { feature: 'offline' },
    },
    {
      path: '/:danza(salsa|bachata)',
      name: 'danza',
      component: DanzaView,
      props: true,
      meta: { requiresAuth: contentRequiresAuth },
    },
    {
      path: '/:danza(salsa|bachata)/:figura',
      name: 'figura',
      component: FiguraView,
      props: route => ({ danza: route.params.danza, figura: route.params.figura }),
      meta: { figurePage: true, requiresAuth: contentRequiresAuth },
    },
    {
      path: '/danza/:danza',
      name: 'danza-legacy',
      redirect: to => ({
        name: 'danza',
        params: { danza: to.params.danza },
      }),
    },
    {
      path: '/figura/:figura',
      name: 'figura-legacy-short',
      component: FiguraView,
      props: route => ({ figura: route.params.figura }),
      meta: { figurePage: true, legacyFigureRoute: true, requiresAuth: contentRequiresAuth },
    },
    {
      path: '/figura/:slug/:figura',
      name: 'figura-legacy',
      component: FiguraView,
      props: route => ({ figura: route.params.figura }),
      meta: { figurePage: true, legacyFigureRoute: true, requiresAuth: contentRequiresAuth },
    },
    {
      path: '/auth',
      name: 'auth',
      component: AuthView,
      meta: { feature: 'auth', guestOnly: true },
    },
    {
      path: '/auth/recovery',
      name: 'auth-recovery',
      component: AuthRecoveryView,
      meta: { feature: 'auth' },
    },
    {
      path: '/auth/success',
      name: 'auth-success',
      component: AuthSuccessView,
      meta: { feature: 'auth' },
    },
    {
      path: '/auth/failure',
      name: 'auth-failure',
      component: AuthFailureView,
      meta: { feature: 'auth' },
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { feature: 'dashboard', requiresAuth: true },
    },
    {
      path: '/dashboard/:section(panoramica|pratica|preferiti|operazioni|catalogo|visualizzazioni|utenti|account)',
      name: 'dashboard-section',
      component: DashboardView,
      props: true,
      meta: { feature: 'dashboard', requiresAuth: true },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach(async (to) => {
  const { feature, requiresAuth, guestOnly } = to.meta

  if (feature && !isFeatureEnabled(feature))
    return { name: 'home' }
  if (requiresAuth && !isFeatureEnabled('auth'))
    return { name: 'home' }
  if (!requiresAuth && !guestOnly)
    return true

  await (requiresAuth
    ? refreshUser()
    : ensureAuth())

  if (requiresAuth && !isLoggedIn.value) {
    return {
      name: 'auth',
      query: { redirect: to.fullPath },
    }
  }
  if (to.name === 'dashboard') {
    const defaultSection = !isAdmin.value && isFeatureEnabled('practice')
      ? 'pratica'
      : 'panoramica'
    const legacySection = to.query.sezione
    const section = [
      'panoramica',
      'pratica',
      'preferiti',
      'operazioni',
      'catalogo',
      'visualizzazioni',
      'utenti',
      'account',
    ].includes(legacySection)
      ? legacySection
      : defaultSection

    return {
      name: 'dashboard-section',
      params: { section },
    }
  }
  if (to.name === 'dashboard-section') {
    if (to.params.section === 'visualizzazioni' && !isAdmin.value) {
      return {
        name: 'dashboard-section',
        params: { section: 'panoramica' },
      }
    }
    if (to.params.section === 'utenti' && !isSuperAdmin.value) {
      return {
        name: 'dashboard-section',
        params: { section: 'panoramica' },
      }
    }
  }
  if (guestOnly && isLoggedIn.value && !(to.name === 'auth' && to.query.recovery === '1'))
    return { name: 'dashboard' }
  return true
})
