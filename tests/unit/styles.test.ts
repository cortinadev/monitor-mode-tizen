/**
 * Static guards on app/src/ui/styles.css. jsdom does not apply the stylesheet, so the "nothing
 * painted over the video" rule is checked on the source: the page must stay transparent and
 * `hidden` must always win over the panels' display rules (docs/product.md §4 and §6).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, '../../app/src/ui/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of every rule whose selector list contains `selector` exactly. */
function declarationsFor(selector: string): string[] {
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];
  return rules
    .filter((rule) => (rule[1] ?? '').split(',').map((part) => part.trim()).includes(selector))
    .map((rule) => (rule[2] ?? '').trim());
}

describe('styles.css', () => {
  it('html and body are transparent', () => {
    for (const selector of ['html', 'body']) {
      const declarations = declarationsFor(selector).join(';');
      expect(declarations).toMatch(/background:\s*transparent/);
    }
  });

  it('#app paints no background of its own', () => {
    expect(declarationsFor('#app').join(';')).not.toMatch(/background/);
  });

  it('[hidden] always hides, whatever display the panel has', () => {
    expect(declarationsFor('[hidden]').join(';')).toMatch(/display:\s*none\s*!important/);
  });

  it('has no animation, transition or blur (no constant animations, no full-screen blur)', () => {
    expect(css).not.toMatch(/\banimation\b|\btransition\b|backdrop-filter|blur\(/);
  });
});
