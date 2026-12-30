const CATEGORY_TEMPLATES = {
  'blended spices': [
    { key: 'Spice Blend Profile', placeholder: 'e.g. Aromatic Roasted Whole & Ground Spices' },
    { key: 'Recommended Dish', placeholder: 'e.g. Curries, Sabzi, Gravies' },
    { key: 'Form', placeholder: 'e.g. Fine Ground Powder' },
    { key: 'Packaging Type', placeholder: 'e.g. Mono-Carton / Tamper-Evident Pouch' },
    { key: 'Shelf Life', placeholder: 'Configurable in Admin (e.g. 12 Months)' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
  'pure spices': [
    { key: 'Spice Type', placeholder: 'e.g. Single-Origin Ground Spice' },
    { key: 'Heat / Color Profile', placeholder: 'e.g. Mild / Vibrant Curcumin Golden' },
    { key: 'Form', placeholder: 'e.g. Fine Ground Powder' },
    { key: 'Packaging Type', placeholder: 'e.g. Moisture-Lock Pouch / Box' },
    { key: 'Shelf Life', placeholder: 'Configurable in Admin' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
  asafoetida: [
    { key: 'Hing Type', placeholder: 'e.g. Compounded Asafoetida Powder' },
    { key: 'Culinary Use', placeholder: 'e.g. Tempering (Tadka), Dals, Pickles' },
    { key: 'Container', placeholder: 'e.g. Airtight Bottle / Jar' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
  'exotic range': [
    { key: 'Grade / Selection', placeholder: 'e.g. Specialty Whole / Festive Grade' },
    { key: 'Culinary Pairing', placeholder: 'e.g. Shahi Desserts, Milk, Biryanis' },
    { key: 'Packaging Type', placeholder: 'e.g. Airtight Specialty Pack' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
  paste: [
    { key: 'Consistency', placeholder: 'e.g. Smooth Culinary Paste' },
    { key: 'Culinary Use', placeholder: 'e.g. Marinades, Stir-Fries, Base Gravies' },
    { key: 'Storage After Opening', placeholder: 'e.g. Refrigerate & consume promptly' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
  tasteeto: [
    { key: 'Cuisine Style', placeholder: 'e.g. Italian / Continental / Fusion' },
    { key: 'Key Herbs & Notes', placeholder: 'e.g. Oregano, Basil, Crushed Chilli, Garlic' },
    { key: 'Container', placeholder: 'e.g. Sprinkler Jar / Sachet' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
  'eazy chef': [
    { key: 'Preparation Style', placeholder: 'e.g. Ready-to-Cook Gravy Mix' },
    { key: 'Estimated Cook Time', placeholder: 'e.g. 15-20 Minutes' },
    { key: 'Servings', placeholder: 'Configurable in Admin' },
    { key: 'Country of Origin', placeholder: 'India' },
  ],
};

export function getSpecificationTemplateForCategory(categoryArg, subcategoryArg = '') {
  const isObj = categoryArg && typeof categoryArg === 'object';
  const cat = String(isObj ? categoryArg.categoryName || '' : categoryArg || '').trim().toLowerCase();
  const sub = String(isObj ? categoryArg.subcategoryName || '' : subcategoryArg || '').trim().toLowerCase();

  if (CATEGORY_TEMPLATES[sub]) return CATEGORY_TEMPLATES[sub];
  if (CATEGORY_TEMPLATES[cat]) return CATEGORY_TEMPLATES[cat];

  return [
    { key: 'Form', placeholder: 'e.g. Powder / Paste / Whole' },
    { key: 'Packaging Type', placeholder: 'e.g. Pouch / Box / Jar' },
    { key: 'Dietary Type', placeholder: '100% Vegetarian' },
    { key: 'Country of Origin', placeholder: 'India' },
  ];
}

export function applySpecificationTemplate(existingSpecs = [], templateSpecs = []) {
  const kept = (existingSpecs || []).filter(
    (row) => row?.key && String(row.value || '').trim().length > 0
  );
  const existingKeys = new Set(kept.map((r) => String(r.key).trim().toLowerCase()));

  const merged = [...kept];
  for (const tpl of templateSpecs || []) {
    const normalized = String(tpl.key || '').trim().toLowerCase();
    if (normalized && !existingKeys.has(normalized)) {
      merged.push({ key: tpl.key, value: '' });
      existingKeys.add(normalized);
    }
  }
  return merged;
}
