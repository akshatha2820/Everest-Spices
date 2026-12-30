import { describe, expect, it } from 'vitest';
import { ADMIN_NAV_GROUPS, ROOT_CATEGORY_NAMES } from '../../config/navigation';

describe('Everest Spices Scope & Security Guardrails', () => {
  it('seeds exact 7 confirmed Everest spice categories', () => {
    expect(ROOT_CATEGORY_NAMES).toEqual([
      'Blended Spices',
      'Pure Spices',
      'Asafoetida',
      'Exotic Range',
      'Paste',
      'Tasteeto',
      'Eazy Chef',
    ]);
  });

  it('keeps Admin navigation strictly within /admin routes', () => {
    const allRoutes = ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.to));
    expect(allRoutes.length).toBeGreaterThanOrEqual(22);
    for (const route of allRoutes) {
      expect(route.startsWith('/admin')).toBe(true);
      expect(route).not.toMatch(/checkout|cart|razorpay/i);
    }
  });
});
