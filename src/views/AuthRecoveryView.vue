<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { resetPassword } from '../lib/auth.js'

const route = useRoute()
const router = useRouter()
const token = window.passwordRecoveryToken || {
  userId: route.query.userId,
  secret: route.query.secret,
}
delete window.passwordRecoveryToken

const validToken = typeof token.userId === 'string' && token.userId.length > 0
  && typeof token.secret === 'string' && token.secret.length > 0
const password = ref('')
const confirmPassword = ref('')
const error = ref(validToken ? '' : 'Il link non è valido o è scaduto. Richiedine uno nuovo.')
const isLoading = ref(false)
const completed = ref(false)

onMounted(() => {
  if (Object.keys(route.query).length || route.hash)
    router.replace({ name: 'auth-recovery' })
})

async function submit() {
  error.value = ''
  if (password.value !== confirmPassword.value) {
    error.value = 'Le password non coincidono.'
    return
  }
  isLoading.value = true
  try {
    await resetPassword(token.userId, token.secret, password.value)
    token.userId = ''
    token.secret = ''
    password.value = ''
    confirmPassword.value = ''
    completed.value = true
  } catch (cause) {
    error.value = ['user_invalid_token', 'user_not_found'].includes(cause.type)
      ? 'Il link non è valido o è scaduto. Richiedine uno nuovo.'
      : cause.message || 'Impossibile reimpostare la password. Riprova.'
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <main class="auth container">
    <section class="card">
      <h1 class="script">
        Nuova password
      </h1>
      <p v-if="completed" class="message" role="status">
        Password aggiornata. Ora puoi accedere con la nuova password.
      </p>
      <template v-else>
        <p class="message">
          Scegli una nuova password di almeno 8 caratteri.
        </p>
        <form v-if="validToken" class="form" @submit.prevent="submit">
          <label>
            Nuova password
            <input v-model="password" type="password" name="password" autocomplete="new-password" minlength="8" required>
          </label>
          <label>
            Conferma password
            <input
              v-model="confirmPassword" type="password" name="confirmPassword" autocomplete="new-password"
              minlength="8" :aria-invalid="confirmPassword.length > 0 && password !== confirmPassword" required
            >
          </label>
          <p v-if="error" class="errore" role="alert">
            {{ error }}
          </p>
          <button type="submit" class="btn btn-primary" :disabled="isLoading">
            {{ isLoading ? 'Salvataggio…' : 'Salva password' }}
          </button>
        </form>
        <p v-else class="errore" role="alert">
          {{ error }}
        </p>
      </template>
      <RouterLink class="back" :to="completed ? '/auth' : '/auth?recovery=1'">
        {{ completed ? 'Torna al login' : 'Richiedi un nuovo link' }}
      </RouterLink>
    </section>
  </main>
</template>

<style scoped>
.auth {
  display: grid;
  place-items: center;
  min-height: 70dvh;
  padding: 1.5rem 0;
}

.card {
  width: min(100%, 440px);
  padding: clamp(1.25rem, 5vw, 2.25rem);
  border: 1px solid var(--line);
  border-radius: 1rem;
  background: var(--ink-2);
  box-shadow: var(--shadow);
}

h1 {
  font-size: 3.2rem;
  line-height: 1;
}

.message {
  margin: 0.25rem 0 1.5rem;
  color: var(--muted);
}

.form {
  display: grid;
  gap: 1rem;
}

label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.95rem;
  font-weight: 600;
}

input {
  min-height: 3rem;
  padding: 0.7rem 0.9rem;
  border: 1px solid var(--input-line);
  border-radius: 0.7rem;
  background: var(--input-bg);
  color: var(--text);
  font-size: 1rem;
}

input:focus {
  border-color: var(--focus);
}

.errore {
  margin: 0;
  padding: 0.7rem 0.9rem;
  border: 1px solid var(--salsa);
  border-radius: 12px;
  background: rgba(225, 29, 72, 0.18);
}

.back {
  display: block;
  margin-top: 1.5rem;
  color: var(--text);
  text-align: center;
  text-underline-offset: 3px;
}
</style>
