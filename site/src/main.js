import { mount } from 'svelte';
import '@fontsource-variable/bricolage-grotesque';
import './site.css';
import App from './App.svelte';
import { start } from '../../src/client/index.ts';
import { receive } from './received.svelte.js';

// Published, there is no Vite plugin to start the picker, and no server to send to.
// Before the page, as the plugin does: the picker has to listen first.
if (__ONLINE__) start({ endpoint: '', toggleCode: 'KeyP', dir: '.zapfix', send: receive });
mount(App, { target: document.getElementById('app') });
