import { CartItem, Product } from '../types';

/**
 * Returns the physical available stock count for a specific product and size variant.
 */
export const getProductVariantStock = (product: Product, size?: string): number => {
  if (!product) return 0;
  if (size && product.sizeStock && Object.keys(product.sizeStock).length > 0) {
    if (product.sizeStock[size] !== undefined) {
      return Math.max(0, Number(product.sizeStock[size]) || 0);
    }
  }
  if (typeof product.stockCount === 'number') {
    return Math.max(0, Number(product.stockCount) || 0);
  }
  return 25;
};

/**
 * Normalizes color representation so that 'Default', 'Standard', and empty values
 * resolve consistently to avoid duplicate cart rows.
 */
export const normalizeColorName = (color?: string, product?: Product): string => {
  const trimmed = (color || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'default' || trimmed.toLowerCase() === 'standard') {
    return product?.colors?.[0]?.name?.trim() || 'Default';
  }
  return trimmed;
};

/**
 * Returns the total quantity of a specific product and size already in the cart.
 */
export const getTotalCartQtyForVariant = (
  cartItems: CartItem[],
  productId: string,
  size: string
): number => {
  if (!cartItems || !Array.isArray(cartItems)) return 0;
  return cartItems
    .filter((i) => i.product && i.product.id === productId && i.selectedSize === size)
    .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
};

/**
 * Merges duplicate cart items with identical product ID, selected size, and color.
 * Preserves every valid product and its exact requested quantity.
 * NEVER silently removes valid cart items or reduces quantities behind the scenes.
 * Stock availability issues are flagged for user adjustment in the UI.
 */
export const sanitizeAndDeduplicateCart = (items: CartItem[]): CartItem[] => {
  if (!items || !Array.isArray(items) || items.length === 0) return [];

  const merged: CartItem[] = [];

  for (const rawItem of items) {
    if (!rawItem || !rawItem.product || !rawItem.product.id) continue;
    const normSize = (rawItem.selectedSize || 'M').trim();
    const normColor = normalizeColorName(rawItem.selectedColor, rawItem.product);
    const qty = Math.max(1, Number(rawItem.quantity) || 1);

    const existingIdx = merged.findIndex(
      (m) =>
        m.product.id === rawItem.product.id &&
        m.selectedSize === normSize &&
        normalizeColorName(m.selectedColor, m.product).toLowerCase() === normColor.toLowerCase()
    );

    if (existingIdx > -1) {
      merged[existingIdx].quantity += qty;
    } else {
      merged.push({
        ...rawItem,
        selectedSize: normSize,
        selectedColor: normColor,
        quantity: qty,
      });
    }
  }

  return merged;
};
