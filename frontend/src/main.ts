import { createApp } from 'vue';
import 'bootstrap/dist/css/bootstrap.min.css';
import './style.css';
import { NavigationController } from './application/controllers/navigation-controller.ts';
import { HashNavigationAdapter } from './adapters/browser/hash-navigation.ts';
import { WindowRedirectAdapter } from './adapters/browser/window-redirect.ts';
import { createClients } from './bootstrap/clients.ts';
import App from './presentation/vue/App.vue';

const navigation = new NavigationController(new HashNavigationAdapter());
const clients = createClients(fetch.bind(globalThis), new WindowRedirectAdapter());
createApp(App, { navigation, clients }).mount('#app');
