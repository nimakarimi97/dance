import { createApp } from 'vue'
import App from './App.vue'
import { client } from './lib/appwrite.js'
import { router } from './router.js'
import './style.css'

createApp(App).use(router).mount('#app')

client.ping().catch(err => console.warn('Appwrite ping failed:', err))
