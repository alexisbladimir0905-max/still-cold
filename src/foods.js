// Fridge and freezer rules follow the two FoodSafety.gov power-outage charts (reviewed 8 Aug 2024).
// f: what happens in the fridge once the cold is gone ('toss' | 'keep').  z: same for the freezer once thawed.
// days: fridge limit in the FoodSafety.gov cold storage chart (reviewed 19 Sep 2023), upper end, only where the chart has one.
//       'Raw meat' uses the ground meat row, the strictest that could apply.
// freeze: USDA suggests freezing it ahead of a cut.  rank: what to eat first (1 = first).
export const FOODS = {
  chicken: { en: 'Raw chicken', es: 'Pollo crudo', days: 2, f: 'toss', z: 'toss', freeze: true, rank: 1, art: 'drum', c: '#F2A98F' },
  meat:    { en: 'Raw meat', es: 'Carne cruda', days: 2, f: 'toss', z: 'toss', freeze: true, rank: 1, art: 'steak', c: '#D9574A' },
  fish:    { en: 'Fish or shrimp', es: 'Pescado o camarón', days: 3, f: 'toss', z: 'toss', freeze: true, rank: 1, art: 'fish', c: '#7FA9B8' },
  leftovers:{ en: 'Leftovers', es: 'Sobras', days: 4, f: 'toss', z: 'toss', freeze: true, rank: 2, art: 'box', c: '#E8A13C' },
  soup:    { en: 'Soup or stew', es: 'Sopa o guiso', days: 4, f: 'toss', z: 'toss', freeze: true, rank: 2, art: 'pot', c: '#C8663C' },
  rice:    { en: 'Cooked rice or pasta', es: 'Arroz o pasta cocidos', days: 4, f: 'toss', z: 'toss', freeze: false, rank: 2, art: 'bowl', c: '#F4EBD0' },
  milk:    { en: 'Milk', es: 'Leche', f: 'toss', z: 'toss', freeze: true, rank: 3, art: 'carton', c: '#FFFFFF' },
  yogurt:  { en: 'Yogurt', es: 'Yogur', f: 'toss', z: 'toss', freeze: false, rank: 3, art: 'cup', c: '#F3C3D3' },
  eggs:    { en: 'Eggs', es: 'Huevos', days: 35, f: 'toss', z: 'toss', freeze: false, rank: 3, art: 'eggs', c: '#E9C7A2' },
  softcheese:{ en: 'Fresh or soft cheese', es: 'Queso fresco', f: 'toss', z: 'toss', freeze: false, rank: 3, art: 'round', c: '#FFF6DC' },
  ham:     { en: 'Ham or cooked sausages', es: 'Jamón o salchichas cocidas', days: 5, f: 'toss', z: 'toss', freeze: true, rank: 2, art: 'links', c: '#E58A83' },
  cutfruit:{ en: 'Cut fruit', es: 'Fruta cortada', f: 'toss', z: 'keep', freeze: false, rank: 3, art: 'slice', c: '#F0634F' },
  salad:   { en: 'Washed or cut greens', es: 'Verdura cortada', f: 'toss', z: 'toss', freeze: false, rank: 4, art: 'bag', c: '#7DBB5B' },
  mayo:    { en: 'Open mayonnaise', es: 'Mayonesa abierta', f: 'toss', z: 'toss', freeze: false, rank: 4, art: 'jar', c: '#FFF3C4' },
  formula: { en: 'Open baby formula', es: 'Leche de fórmula abierta', f: 'toss', z: 'toss', freeze: false, rank: 1, art: 'bottle', c: '#F7F3FF' },
  hardcheese:{ en: 'Hard cheese', es: 'Queso duro', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'wedge', c: '#F6C445' },
  butter:  { en: 'Butter', es: 'Mantequilla', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'stick', c: '#FBE27A' },
  fruit:   { en: 'Whole fruit', es: 'Fruta entera', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'apple', c: '#D8433B' },
  veg:     { en: 'Whole vegetables', es: 'Verdura entera', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'carrot', c: '#F08A2E' },
  ketchup: { en: 'Ketchup or mustard', es: 'Kétchup o mostaza', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'squeeze', c: '#C9362C' },
  jam:     { en: 'Jam', es: 'Mermelada', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'jar', c: '#8E2F4B' },
  bread:   { en: 'Bread or tortillas', es: 'Pan o tortillas', f: 'keep', z: 'keep', freeze: false, rank: 9, art: 'loaf', c: '#D99A55' },
  icecream:{ en: 'Ice cream', es: 'Helado', f: 'toss', z: 'icecream', freeze: false, rank: 1, art: 'tub', c: '#B7D6F2' },
  frozenveg:{ en: 'Frozen vegetables', es: 'Verdura congelada', f: 'toss', z: 'toss', freeze: false, rank: 4, art: 'bag', c: '#86C58A' },
};
