<script>
  import logo from '../../docs/images/logo.svg';
  import Dashboard from '../../demo/app/src/App.svelte';
  import Spacing from '../../test/playground/src/Spacing.svelte';
  import Shapes from '../../test/playground/src/Shapes.svelte';
  import Layers from '../../test/playground/src/Layers.svelte';
  import Live from '../../test/playground/src/Live.svelte';
  import Received from './Received.svelte';
  import Install from './Install.svelte';
  // The button is the shortcut, for someone who does not know it yet.
  const pick = () => document.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'KeyP', key: 'p' }));
</script>

<div class="hero">
  <div class="page">
    <header>
      <img src={logo} alt="" width="44" height="44" />
      <b>zapfix</b>
      <a href="#install">Install</a>
      <a href="https://github.com/shdennlin/zapfix">GitHub</a>
    </header>
    <h1>Point at what looks wrong, and tell your AI.</h1>
    <p class="intro">This dashboard has too much space in two places. Pick them, write what should change, and press Send to see what your AI gets.</p>
    <div class="start">
      <button onclick={pick}>Start picking</button>
      <span>or press Alt+P</span>
    </div>
  </div>
</div>

<div class="page">
  <div class="acme"><Dashboard /></div>
  <Received />
</div>

<div class="cases">
  <div class="page">
    <h2>Harder things to pick</h2>
    <p>Each of these is awkward in its own way. Try the picker on them.</p>
    <Spacing />
    <Shapes />
    <Layers />
    <Live />
  </div>
</div>

<div class="page"><Install /></div>

<style>
  .page { max-width: 1120px; margin: 0 auto; padding: 0 32px; }
  .hero { padding-bottom: 190px; background: var(--blue); color: #fff; }
  header { display: flex; align-items: center; gap: 12px; padding: 20px 0; }
  header b { margin-right: auto; font-size: 24px; }
  header a { margin-left: 12px; color: #fff; text-underline-offset: 4px; }
  header img { border: 2px solid #fff; border-radius: 12px; }
  h1 { max-width: 17ch; margin: 36px 0 20px; font-size: clamp(38px, 6vw, 68px); font-weight: 750; line-height: 1.02; letter-spacing: -0.02em; text-wrap: balance; }
  .intro { max-width: 62ch; margin: 0 0 20px; font-size: 19px; }
  .start { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
  .start button { padding: 12px 24px; border: 0; border-radius: 10px; background: var(--bolt); color: var(--deep); font-size: 19px; font-weight: 700; cursor: pointer; }
  .start button:active { transform: translateY(1px); }
  .acme { margin-top: -150px; overflow: hidden; border: 3px solid var(--deep); border-radius: 14px; background: #f4f5f7; color: #1b2130; font: 15px/1.5 system-ui, sans-serif; }
  .cases { padding: 72px 0 40px; border-top: 1px solid var(--line); }
  .cases h2 { margin: 0 0 8px; font-size: 32px; line-height: 1.15; }
  .cases p { margin: 0 0 32px; color: var(--soft); }
  @media (max-width: 800px) { .page { padding: 0 20px; } .cases { padding-top: 48px; } }
</style>
