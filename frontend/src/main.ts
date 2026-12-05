import { createApp } from 'vue';
import 'bootstrap/dist/css/bootstrap.min.css';
import './style.css';
import { NavigationController } from './application/controllers/navigation-controller.ts';
import { HashNavigationAdapter } from './adapters/browser/hash-navigation.ts';
import App from './App.vue';

const navigation = new NavigationController(new HashNavigationAdapter());
createApp(App, { navigation }).mount('#app');
