// Where each shelf sits in the picture of the fridge, as fractions of its height, and the order of the foods in food.webp.
// Both pictures are our own renders. The fridge was measured by the script that drew it.
export const SHELVES = { sz: .2432, s1: .4319, s2: .5822, s3: .7325, s4: .8828 };
export const ORDER = ['chicken', 'meat', 'fish', 'leftovers', 'soup', 'rice', 'milk', 'yogurt', 'eggs', 'softcheese', 'ham', 'cutfruit', 'salad', 'mayo', 'formula', 'hardcheese', 'butter', 'fruit', 'veg', 'ketchup', 'jam', 'bread', 'icecream', 'frozenveg'];
/** Background position of a food in the sheet, 6 across and 4 down. */
export const art = kind => { const n = ORDER.indexOf(kind); return `background-position:${n % 6 * 20}% ${Math.floor(n / 6) * 100 / 3}%`; };
