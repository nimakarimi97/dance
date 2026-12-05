<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { webAnalytics } from '../lib/appwrite.js'
import { authError, isLoggedIn, refreshUser, signInWithMagicUrlToken } from '../lib/auth.js'

const route = useRoute()
const router = useRouter()
const status = ref('in-progress')
const error = ref('')

onMounted(async () => {
  const redirect = typeof route.query.redirect === 'string'
    && route.query.redirect.startsWith('/')
    && !route.query.redirect.startsWith('//')
    ? route.query.redirect
    : '/dashboard'
  const hasToken = 'userId' in route.query || 'secret' in route.query

  try {
    if (hasToken) {
      const { userId, secret } = route.query
      if (typeof userId !== 'string' || typeof secret !== 'string') {
        throw new Error('Il link di accesso non è valido o è scaduto.')
      }
      await router.replace({
        name: 'auth-success',
        query: route.query.redirect
          ? { redirect }
          : {},
      })
      await signInWithMagicUrlToken(userId, secret)
    } else {
      await refreshUser()
    }

    if (isLoggedIn.value) {
      if (!hasToken)
        webAnalytics.track('sign_in_completed', { method: 'google' })
      return router.replace(redirect)
    }
    throw new Error(authError.value || 'Sessione Appwrite non disponibile dopo l’accesso. Riprova.')
  } catch (cause) {
    status.value = 'error'
    error.value = cause.message || 'Accesso non riuscito. Riprova.'
  }
})
</script>

<template>
  <main class="container auth-progress">
    <div v-if="status === 'in-progress'" class="progress-content" role="status">
      <span class="progress-spinner" aria-hidden="true" />
      <p>Stiamo preparando il tuo spazio</p>
    </div>
    <template v-else>
      <section class="auth-error">
        <h1 class="script">
          Accesso non completato
        </h1>
        <p>{{ error }}</p>
        <RouterLink to="/auth" class="btn btn-primary">Torna al login</RouterLink>
      </section>
    </template>
  </main>
</template>

<style scoped>
.auth-progress {
  display: grid;
  place-items: center;
  min-height: 60dvh;
  padding-block: 2rem;
}

.progress-content {
  display: grid;
  justify-items: center;
  gap: 1.25rem;
  width: min(100%, 22rem);
  padding: 2rem 1.5rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--ink-2);
  box-shadow: 0 18px 44px rgba(2, 6, 23, 0.24);
  text-align: center;
}

.progress-content p,
.auth-error p {
  margin: 0;
  color: var(--muted);
}

.progress-spinner {
  width: 2.75rem;
  height: 2.75rem;
  border: 3px solid var(--line);
  border-top-color: var(--accent-text);
  border-right-color: var(--bachata);
  border-radius: 50%;
  animation: auth-spin 0.9s linear infinite;
}

.auth-error {
  display: grid;
  justify-items: center;
  gap: 1rem;
  text-align: center;
}

.auth-error h1 {
  font-size: 2.6rem;
}

@keyframes auth-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
