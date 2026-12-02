// Assigns every product to one of ~20 broad departments, using the catalog's own section/heading text first
// and the product name second. Edit the RULES below to adjust; the first matching rule wins.
export const RULES = [
  ['Displays & Merchandising', /\b(display|planogram|merchandising|shipper|rack|prepack|counter-?top|free-?standing|dump bin|sampler pack)\b/i],
  ['Baking & Pantry', /\b(baking|vanilla|flavorings?|food coloring|molasses|sweeteners?|flours?|mustards?|tuna|salmon|sardines?|sausages?|pastries|toaster|crisps|pickles?|olives?|ketchup|salsa|hummus|dips?|jerky|tomato(es)?|aioli)\b/i],
  ['Kitchen, Bags & Home Goods', /\b(infusers?|strainers?|utensils?|skewers?|baskets?|totes?|chicobag|reusable|storage)\b/i],
  ['Apparel & Socks', /\b(socks?|underwear|boxers?|briefs?|tees?|t-?shirts?|apparel|clothing|bras?|robes?|slippers?)\b/i],
  ['Pet Care', /\b(dogs?|cats?|pets?|canine|feline|kitten|puppy)\b/i],
  ['Baby & Kids', /\b(baby|babies|infants?|kids?|children'?s?|toddlers?|diaper)\b/i],
  ['Oral Care', /\b(dental|toothpaste|tooth\w*|mouthwash|mouth rinse|floss|toothbrush|whitening|oral care|breath)\b/i],
  ['Candles & Home Fragrance', /\b(candles?|wax melts?|incense|air freshener|room spray|plug-?ins?|potpourri)\b/i],
  ['Essential Oils & Aromatherapy', /\b(essential oils?|aromatherapy|diffusers?|roll-?ons?|castor oil|carrier oil|absolute|hydrosol)\b/i],
  ['Laundry & Household Cleaning', /\b(laundry|detergent|dish(washing|washer| soap)?|cleaners?|cleaning|sponges?|scrub brush|disinfect|bleach|fabric softener|dryer|toilet|surface|glass cleaner|household|hand soap refill|castile)\b/i],
  ['Hair Care', /\b(hair|shampoo|conditioner|scalp|curl|styling|hair color|hair dye|herbatint|comb|brush)\b/i],
  ['Makeup & Nail Care', /\b(makeup|cosmetics?|mascara|foundation|concealer|eye ?shadow|eyeliner|eyebrow|blush|bronzer|powder|primer|lipstick|lip ?(color|gloss|liner|stain|tint)|nail|polish|lashes?|mineral fusion|beauty tools?|palette)\b/i],
  ['Lip Care', /\b(lip balms?|lip care|lip butter|lip scrub|lips|chapstick)\b/i],
  ['Sun Care', /\b(sun ?(care|screen|block)|spf|after sun|tanning)\b/i],
  ['Deodorant & Personal Care', /\b(deodorants?|antiperspirant|feminine|menstrual|period|pads?|tampons?|razors?|shav(e|ing)|condoms?|intimate|personal care|personal lubricant|wipes|cotton|first aid|bandages?|insect|repellents?|bug|buzz|sanitizer|hand sanitizer)\b/i],
  ['Skin & Body Care', /\b(skin|body|lotions?|creams?|facial|face|serums?|moisturi[sz]|cleansers?|toners?|masks?|scrubs?|exfoliat\w*|soaps?|bath|shower|salves?|balms?|butters?|oils?|bubble|fizzy|massage|hand|foot|eye care|anti-?aging|acne|eczema|cbd|cannabis|cannacell|hemp)\b/i],
  ['Tea', /\b(teas?|matcha|chai|kombucha|rooibos|yerba|mate|tisane|herbal tea|infusions?)\b/i],
  ['Coffee', /\b(coffee|espresso|cold ?brew|k-?cups?|creamer)\b/i],
  ['Vitamins & Supplements', /\b(vitamins?|minerals?|supplements?|capsules?|softgels?|veg ?caps|tablets?|probiotics?|prebiotics?|omega|fish oil|collagen|protein|amino|multivitamin|magnesium|zinc|calcium|iron|biotin|melatonin|b-?12|d3|turmeric|ashwagandha|elderberry|gummies|chewables?|immunity|digestive|joint|sleep|energy|wellness|health|greens|superfoods?|electrolytes?|hydration|cognitive|brain|herbal extracts?|tinctures?|liquid herbal|tonics?|bitters|formulas?|stomach|stress|calm|extracts?|herbs?|botanical|detox|cleanse|fiber|enzymes?)\b/i],
  ['Homeopathic & Remedies', /\b(homeopath\w*|remedy|remedies|boiron|arnica|flower essences?|rescue|cold|flu|cough|allergy|itch|bite|pain relief|sinus|nasal|throat|lozenges?|drops)\b/i],
  ['Spices, Herbs & Seasonings', /\b(spices?|seasonings?|herbs?|salt|pepper|rubs?|blends?|vanilla|cinnamon|garlic|onion|paprika|cumin|oregano|basil|thyme|curry|chili|nutritional yeast|marinades?|bulk products|culinary herbs)\b/i],
  ['Baking & Pantry', /\b(baking|flours?|sugars?|sweeteners?|honey|syrups?|molasses|stevia|agave|cooking|oils?|vinegars?|extracts?|mixes?|pancake|oats?|oatmeal|grains?|rice|beans?|lentils?|quinoa|pasta|noodles?|sauces?|condiments?|dressings?|broths?|stocks?|soups?|canned|spreads?|nut butters?|jams?|preserves|coconut|pantry|cereal|granola|dried (fruit|vegetables?)|seeds?|nuts?|beverage|drink|juices?|waters?|sodas?|mixers?)\b/i],
  ['Snacks & Treats', /\b(snacks?|chocolates?|candy|candies|bars?|cookies?|crackers?|chips|popcorn|pretzels?|jerky|trail mix|truffles?|brittle|gummy|cacao|treats?|licorice|marshmallow|sweets|dessert)\b/i],
  ['Kitchen, Bags & Home Goods', /\b(bags?|totes?|bottles?|containers?|storage|utensils?|kitchen|reusable|wraps?|straws?|cutlery|mugs?|infusers?|strainers?|grinders?|jars?|tools?|cloths?|towels?|brushes?|accessories|gifts?|tins?|plates?|napkins|lunch)\b/i],
];

// brands whose whole line belongs in one department (used only when the text rules find nothing)
const BRAND_DEFAULT = [[/aura cacia/i, 'Essential Oils & Aromatherapy'], [/frontier|simply organic/i, 'Spices, Herbs & Seasonings'], [/maggie/i, 'Apparel & Socks']];

export function classify(...texts) {
  for (const t of texts) {
    if (!t) continue;
    for (const [dept, re] of RULES) if (re.test(t)) return dept;
  }
  const brand = texts[texts.length - 1] || '';
  for (const [re, d] of BRAND_DEFAULT) if (re.test(brand)) return d;
  return 'Other';
}
