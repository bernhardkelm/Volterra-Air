import { createApp } from 'vue';
import { createPinia } from 'pinia';

import './styles/tokens.css';
import './styles/base.css';
import App from './App.vue';
import router from './router';
import { initTheme } from '@/composables/useTheme.js';

initTheme();

const app = createApp(App);

app.use(createPinia());
app.use(router);

app.mount('#app');
