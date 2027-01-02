export type Framework = 'svelte' | 'react' | 'vue' | 'none';

/** Where an element comes from in the source, as far as the framework's dev build says. */
export interface SourceRef {
  framework: Framework;
  file?: string;
  line?: number;
  column?: number;
  /** The nearest component's name, when the framework gives one. */
  component?: string;
  /** Components from the nearest outwards (names, or file base names). */
  chain: string[];
}

/** Top, right, bottom, left, in CSS pixels. */
export type Sides = readonly [number, number, number, number];

export interface Layout {
  display: string;
  /** Only for a flex container. */
  direction?: string;
  /** Only for a flex or grid container with a gap: `16px`, or `row column`. */
  gap?: string;
}

/** The spacing as the browser computed it. */
export interface BoxModel extends Layout {
  margin: Sides;
  border: Sides;
  padding: Sides;
  parent?: Layout & { tag: string; padding: Sides };
}

/** What the page itself says about the element, with no framework knowledge. */
export interface Target {
  selector: string;
  testid: string | null;
  tag: string;
  classes: string[];
  text: string;
  rect: { x: number; y: number; width: number; height: number };
  /** Not there in notes from before 0.0.4. */
  box?: BoxModel;
}

export interface Note {
  id: number;
  text: string;
  source: SourceRef;
  target: Target;
  /** Path of the page it was written on; a note can outlive a page change until it is sent. */
  page?: string;
  /** In the picker only: the number it got when it was sent, for a note that is kept on the page. */
  sentAs?: number;
}

export interface Batch {
  createdAt: string;
  url: string;
  viewport: { width: number; height: number };
  theme: 'dark' | 'light' | null;
  notes: Note[];
}
