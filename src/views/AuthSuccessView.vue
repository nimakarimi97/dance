<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authError, completeOAuthLogin, refreshUser, isLoggedIn } from '../lib/auth.js'

const router = useRouter()
const route = useRoute()
const status = ref('in-progress')
const error = ref('')

onMounted(async () => {
  try {
    await completeOAuthLogin(route.query.userId, route.query.secret)
  } catch (e) {
    console.error('OAuth session creation failed', e)
    await refreshUser()
  }
  if (isLoggedIn.value) return router.replace({ name: 'dashboard' })

  status.value = 'error'
  error.value = authError.value || 'Sessione Appwrite non disponibile dopo l’accesso. Riprova.'
})
</script>

<template>
  <main class="container auth-progress">
    <div v-if="status === 'in-progress'" class="progress-content" role="status">
      <span class="progress-spinner" aria-hidden="true"></span>
      <p>Stiamo preparando il tuo spazio</p>
    </div>
    <template v-else>
      <section class="auth-error">
        <h1 class="script">Accesso non completato</h1>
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
