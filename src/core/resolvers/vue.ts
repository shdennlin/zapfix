import type { SourceRef } from '../../types.js';

type VueInstance = {
  type?: { __file?: string; name?: string; __name?: string };
  parent?: VueInstance | null;
};

const base = (file: string) => file.split('/').pop() ?? file;

/** Vue 3 (dev build): `__vueParentComponent.type.__file` is the single-file component. */
export function resolveVue(el: Element): SourceRef | null {
  const inst = (el as unknown as { __vueParentComponent?: VueInstance }).__vueParentComponent;
  if (!inst) return null;
  const chain: string[] = [];
  for (let c: VueInstance | null | undefined = inst, n = 0; c && n < 30; c = c.parent, n++) {
    const name = c.type?.name || c.type?.__name || (c.type?.__file ? base(c.type.__file) : null);
    if (name) chain.push(name);
  }
  return { framework: 'vue', file: inst.type?.__file, component: chain[0], chain };
}
