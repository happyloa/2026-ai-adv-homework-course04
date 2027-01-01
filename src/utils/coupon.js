// Coupon rules. Codes are stored in upper case; lookups are case-insensitive.
const COUPONS = Object.freeze({
  FLOWER100: Object.freeze({ amount: 100, minSubtotal: 800, active: true }),
  SPRING10: Object.freeze({ percentOff: 10, maxDiscount: 300, active: true }),
  SUMMER50: Object.freeze({ amount: 50, active: false })
});

function normalizeCouponCode(code) {
  return code.trim().toUpperCase();
}

function calculateDiscount(coupon, subtotal) {
  if (coupon.percentOff === undefined) {
    return coupon.amount;
  }
  // Multiply before dividing so .5 is exact and rounds half up
  const discount = Math.round((subtotal * coupon.percentOff) / 100);
  return Math.min(discount, coupon.maxDiscount);
}

/**
 * Apply one coupon to an order subtotal. Discounts never cover shipping fees.
 * Returns { code, discount, error }: no code means no discount, and `error` is
 * a user-facing message when the coupon cannot be used.
 */
function applyCoupon({ subtotal, code }) {
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    throw new TypeError('subtotal 必須為非負有限數');
  }

  const normalizedCode = normalizeCouponCode(code ?? '');
  if (normalizedCode === '') {
    return { code: null, discount: 0, error: null };
  }

  const reject = error => ({ code: null, discount: 0, error });

  if (!Object.hasOwn(COUPONS, normalizedCode)) {
    return reject('優惠碼無效');
  }

  const coupon = COUPONS[normalizedCode];
  if (!coupon.active) {
    return reject('優惠碼已失效');
  }
  if (coupon.minSubtotal !== undefined && subtotal < coupon.minSubtotal) {
    return reject(`商品小計需滿 ${coupon.minSubtotal} 元才能使用此優惠碼`);
  }

  return { code: normalizedCode, discount: calculateDiscount(coupon, subtotal), error: null };
}

module.exports = {
  COUPONS,
  applyCoupon
};
