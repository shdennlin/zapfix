<script>
  import Scenario from './Scenario.svelte';
</script>

<Scenario id="margin" title="Margin too large" hint="The first line pushes the second one away. Orange should fill the space.">
  <p class="line far" data-testid="margin-far">Order confirmed</p>
  <p class="line">We sent the receipt to your inbox.</p>
</Scenario>

<Scenario id="padding" title="Padding too large" hint="The button is swollen from the inside: green all around the label.">
  <button class="swollen" data-testid="padding-button">Pay now</button>
</Scenario>

<Scenario id="border" title="Border too thick, sides not equal" hint="Yellow shows 12px on the left only. The card lists all four sides.">
  <blockquote data-testid="border-quote">Delivery takes two days longer on islands.</blockquote>
</Scenario>

<Scenario id="gap" title="The gap is the parent's" hint="Pick a plan: it has no margin at all. The purple lines are the parent's gap. Press the up arrow to see the parent.">
  <div class="plans" data-testid="gap-parent">
    <div class="plan" data-testid="gap-child">Basic</div>
    <div class="plan">Team</div>
    <div class="plan">Company</div>
  </div>
</Scenario>

<Scenario id="grid" title="Grid with two gaps" hint="40px between the columns, 16px between the rows.">
  <div class="tiles">
    {#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as day, i}<div class="tile" data-testid={i === 0 ? 'grid-child' : undefined}>{day}</div>{/each}
  </div>
</Scenario>

<Scenario id="auto" title="Centred with margin: auto" hint="The browser turns auto into pixels; those are what you see.">
  <div class="centred" data-testid="auto-margin">I am 200px wide</div>
</Scenario>

<Scenario id="negative" title="Negative margin" hint="The badge is pulled up over the box. The card says so; nothing is drawn for it.">
  <div class="boxed">A box<br />with a badge</div>
  <span class="badge" data-testid="negative-margin">New</span>
</Scenario>

<style>
  .line { margin: 0; }
  .far { margin-bottom: 56px; font-weight: 600; }
  .swollen { padding: 28px 64px; background: var(--accent); color: var(--paper); border: 0; }
  blockquote { margin: 0; padding: 8px 16px; border: 1px solid var(--line); border-left: 12px solid var(--accent); background: var(--paper); }
  .plans { display: flex; flex-wrap: wrap; gap: 48px; padding: 16px; background: var(--paper); border: 1px solid var(--line); }
  .plan { padding: 8px 12px; border: 1px solid var(--line); }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 40px; }
  .tile { padding: 12px; background: var(--paper); border: 1px solid var(--line); }
  .centred { width: 200px; margin: 0 auto; padding: 12px; background: var(--paper); border: 1px solid var(--line); text-align: center; }
  .boxed { width: 180px; padding: 16px; background: var(--paper); border: 1px solid var(--line); }
  .badge { display: inline-block; margin: -14px 0 0 150px; padding: 2px 10px; background: var(--accent); color: var(--paper); }
</style>
