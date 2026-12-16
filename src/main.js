import { mount } from 'svelte';
import './style.css';
import './ui/lab.css';
import App from './App.svelte';

const target = document.getElementById('app');
target.replaceChildren();
mount(App, { target });
