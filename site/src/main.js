import { mount } from 'svelte';
import '@fontsource-variable/bricolage-grotesque';
import './site.css';
import App from './App.svelte';
import { start } from '../../src/client/index.ts';
import { receive } from './received.svelte.js';

// Before the page, as the Vite plugin does: the picker has to listen first.
start({ endpoint: '', toggleCode: 'KeyP', dir: '.zapfix', send: receive });
mount(App, { target: document.getElementById('app') });
