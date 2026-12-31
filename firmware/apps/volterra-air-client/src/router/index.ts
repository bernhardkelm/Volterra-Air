import { createRouter, createWebHistory } from 'vue-router';
import ZonesView from '@/views/ZonesView.vue';
import RoutingView from '@/views/RoutingView.vue';
import MatrixView from '@/views/MatrixView.vue';
import SettingsView from '@/views/SettingsView.vue';
import ZoneSetupView from '@/views/ZoneSetupView.vue';
import SetupView from '@/views/SetupView.vue';
import { ROUTE_NAME } from './routeNames.js';

declare module 'vue-router' {
  interface RouteMeta {
    /** Renders the view without header and navigation, it opens its own connection if it needs one */
    standalone?: boolean;
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: ROUTE_NAME.ZONES, component: ZonesView },
    { path: '/routing', name: ROUTE_NAME.ROUTING, component: RoutingView },
    { path: '/matrix', name: ROUTE_NAME.MATRIX, component: MatrixView },
    { path: '/settings', name: ROUTE_NAME.SETTINGS, component: SettingsView },
    // the server redirects phones in setup mode to this path
    {
      path: '/setup',
      name: ROUTE_NAME.SETUP,
      component: SetupView,
      meta: { standalone: true },
    },
    {
      path: '/zone-setup',
      name: ROUTE_NAME.ZONE_SETUP,
      component: ZoneSetupView,
      meta: { standalone: true },
    },
    { path: '/:pathMatch(.*)*', redirect: { name: ROUTE_NAME.ZONES } },
  ],
});

export default router;
