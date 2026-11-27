import { CartItem, ShopTheLookItem } from '../types';

export interface MatchedComboPair {
  lookId: string;
  lookName: string;
  shirtProductId: string;
  shirtName: string;
  trouserProductId: string;
  trouserName: string;
  discountINR: number;
}

export interface ComboDiscountResult {
  discountINR: number;
  matchedPairsCount: number;
  matchedPairs: MatchedComboPair[];
}

/**
 * Helper to determine if a product belongs to the eligible shirts/tops collection.
 */
export const isShirtProduct = (product?: { category?: string; name?: string } | null): boolean => {
  if (!product) return false;
  const cat = (product.category || '').toUpperCase();
  const name = (product.name || '').toUpperCase();
  if (
    cat.includes('TROUSER') ||
    cat.includes('GURKHA') ||
    cat.includes('PANT') ||
    name.includes('TROUSER') ||
    name.includes('GURKHA') ||
    name.includes('PANT')
  ) {
    return false;
  }
  return (
    cat.includes('SHIRT') ||
    cat.includes('TEE') ||
    cat.includes('POLO') ||
    name.includes('SHIRT') ||
    name.includes('TEE') ||
    name.includes('POLO')
  );
};

/**
 * Helper to determine if a product belongs to the eligible trousers/bottoms collection.
 */
export const isTrouserProduct = (product?: { category?: string; name?: string } | null): boolean => {
  if (!product) return false;
  const cat = (product.category || '').toUpperCase();
  const name = (product.name || '').toUpperCase();
  return (
    cat.includes('TROUSER') ||
    cat.includes('GURKHA') ||
    cat.includes('PANTS') ||
    cat.includes('PANT') ||
    name.includes('TROUSER') ||
    name.includes('GURKHA') ||
    name.includes('PANT')
  );
};

/**
 * Calculates the combo discount (₹100 per matched eligible shirt + trouser pair)
 * from the active Shop the Look combinations and custom Mix & Match pairs.
 *
 * Safety & Invariants:
 * 1. Each shirt unit can pair with at most one trouser unit of an active look or custom combo.
 * 2. Never applies the discount twice to the same item unit.
 * 3. Returns integer rupee discount (1 pair = 100, 2 pairs = 200, etc.).
 * 4. Discount is strictly 0 if only one item is present in the cart.
 */
export function calculateComboDiscount(
  cartItems: CartItem[] | Array<{ product: { id: string; name: string; category?: string }; quantity: number }>,
  looks: ShopTheLookItem[],
  customDiscountPerPairINR: number = 100
): ComboDiscountResult {
  const discountPerPair = typeof customDiscountPerPairINR === 'number' && customDiscountPerPairINR > 0
    ? customDiscountPerPairINR
    : 100;

  if (!cartItems || cartItems.length === 0) {
    return { discountINR: 0, matchedPairsCount: 0, matchedPairs: [] };
  }

  // Filter only visible active looks that have both shirt and trouser configured
  const activeLooks = Array.isArray(looks)
    ? looks
        .filter((l) => l.visible !== false && l.shirtProductId && l.trouserProductId)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    : [];

  // Build a map of remaining quantity available for pairing by product ID
  const availableQuantities: Record<string, number> = {};
  const productObjects: Record<string, any> = {};

  for (const item of cartItems) {
    if (!item || !item.product || !item.product.id) continue;
    const pId = item.product.id;
    const qty = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 0;
    availableQuantities[pId] = (availableQuantities[pId] || 0) + qty;
    if (!productObjects[pId]) {
      productObjects[pId] = item.product;
    }
  }

  const matchedPairs: MatchedComboPair[] = [];
  let totalDiscountINR = 0;

  // 1. Pair items greedily across active configured looks first
  for (const look of activeLooks) {
    const sId = look.shirtProductId;
    const tId = look.trouserProductId;

    // Both shirt and trouser must be present in available cart pool
    const shirtAvail = availableQuantities[sId] || 0;
    const trouserAvail = availableQuantities[tId] || 0;

    if (shirtAvail > 0 && trouserAvail > 0) {
      // Form complete pairs (1 shirt + 1 trouser)
      const pairs = Math.min(shirtAvail, trouserAvail);

      if (pairs > 0) {
        // Deduct used quantities from the pool so they can't be used again
        availableQuantities[sId] -= pairs;
        availableQuantities[tId] -= pairs;

        const comboDiscount = pairs * discountPerPair;
        totalDiscountINR += comboDiscount;

        for (let i = 0; i < pairs; i++) {
          matchedPairs.push({
            lookId: look.id,
            lookName: look.name,
            shirtProductId: sId,
            shirtName: productObjects[sId]?.name || 'Shirt',
            trouserProductId: tId,
            trouserName: productObjects[tId]?.name || 'Trouser',
            discountINR: discountPerPair,
          });
        }
      }
    }
  }

  // 2. Pair remaining customized eligible shirts + trousers (Mix & Match combos)
  const remainingShirtIds = Object.keys(availableQuantities).filter(
    (id) => availableQuantities[id] > 0 && isShirtProduct(productObjects[id])
  );
  const remainingTrouserIds = Object.keys(availableQuantities).filter(
    (id) => availableQuantities[id] > 0 && isTrouserProduct(productObjects[id])
  );

  let sIdx = 0;
  let tIdx = 0;

  while (sIdx < remainingShirtIds.length && tIdx < remainingTrouserIds.length) {
    const sId = remainingShirtIds[sIdx];
    const tId = remainingTrouserIds[tIdx];

    const sQty = availableQuantities[sId] || 0;
    const tQty = availableQuantities[tId] || 0;

    if (sQty <= 0) {
      sIdx++;
      continue;
    }
    if (tQty <= 0) {
      tIdx++;
      continue;
    }

    const pairs = Math.min(sQty, tQty);
    availableQuantities[sId] -= pairs;
    availableQuantities[tId] -= pairs;

    const comboDiscount = pairs * discountPerPair;
    totalDiscountINR += comboDiscount;

    for (let i = 0; i < pairs; i++) {
      matchedPairs.push({
        lookId: 'mix-and-match',
        lookName: 'OX Mix & Match Combo',
        shirtProductId: sId,
        shirtName: productObjects[sId]?.name || 'Shirt',
        trouserProductId: tId,
        trouserName: productObjects[tId]?.name || 'Trouser',
        discountINR: discountPerPair,
      });
    }

    if (availableQuantities[sId] <= 0) sIdx++;
    if (availableQuantities[tId] <= 0) tIdx++;
  }

  return {
    discountINR: totalDiscountINR,
    matchedPairsCount: matchedPairs.length,
    matchedPairs,
  };
}
