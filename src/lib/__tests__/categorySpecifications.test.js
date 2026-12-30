import { describe, expect, it } from 'vitest';
import {
  applySpecificationTemplate,
  getSpecificationTemplateForCategory,
} from '../categorySpecifications';

describe('getSpecificationTemplateForCategory (Spices & Culinary)', () => {
  it('returns blended spice specifications for Blended Spices', () => {
    const specs = getSpecificationTemplateForCategory({
      categoryName: 'Blended Spices',
    });
    const keys = specs.map((s) => s.key);
    expect(keys).toContain('Spice Blend Profile');
    expect(keys).toContain('Recommended Dish');
  });

  it('matches Tasteeto and Eazy Chef templates case-insensitively', () => {
    const tasteeto = getSpecificationTemplateForCategory({ categoryName: 'tasteeto' });
    expect(tasteeto.map((s) => s.key)).toContain('Cuisine Style');

    const eazy = getSpecificationTemplateForCategory({ categoryName: 'Eazy Chef' });
    expect(eazy.map((s) => s.key)).toContain('Estimated Cook Time');
  });
});

describe('applySpecificationTemplate', () => {
  it('keeps non-empty user values, drops stale empty keys, and appends missing category keys', () => {
    const result = applySpecificationTemplate(
      [
        { key: 'Country of Origin', value: 'India' },
        { key: 'Old Unused Key', value: '' },
      ],
      [
        { key: 'Form', placeholder: '' },
        { key: 'Country of Origin', placeholder: '' },
      ]
    );

    expect(result).toEqual([
      { key: 'Country of Origin', value: 'India' },
      { key: 'Form', value: '' },
    ]);
  });
});
