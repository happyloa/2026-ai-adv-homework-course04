const { COUPONS, applyCoupon } = require('../src/utils/coupon');

describe('Coupon module', () => {
  describe('折扣計算', () => {
    it.each([
      ['FLOWER100 剛好滿 800 元', 'FLOWER100', 800, 100],
      ['FLOWER100 超過門檻仍折 100 元', 'FLOWER100', 5000, 100],
      ['SPRING10 打 9 折', 'SPRING10', 1000, 100],
      ['SPRING10 小數捨去', 'SPRING10', 1234, 123],
      ['SPRING10 小數 .5 進位', 'SPRING10', 1235, 124],
      ['SPRING10 剛好達到上限', 'SPRING10', 3000, 300],
      ['SPRING10 超過上限以 300 元計', 'SPRING10', 3500, 300]
    ])('%s', (_label, code, subtotal, discount) => {
      expect(applyCoupon({ subtotal, code })).toEqual({ code, discount, error: null });
    });
  });

  it.each(['flower100', 'Flower100', ' FLOWER100 '])('不分大小寫並以大寫記錄：%j', code => {
    expect(applyCoupon({ subtotal: 800, code })).toEqual({
      code: 'FLOWER100',
      discount: 100,
      error: null
    });
  });

  it.each([undefined, null, '', '  '])('未輸入優惠碼時折扣為 0：%j', code => {
    expect(applyCoupon({ subtotal: 800, code })).toEqual({ code: null, discount: 0, error: null });
  });

  it.each([
    ['不存在的優惠碼', 'NOT-A-COUPON', 1000, '無效'],
    ['物件原型屬性', 'constructor', 1000, '無效'],
    ['已失效的優惠碼', 'SUMMER50', 1000, '已失效'],
    ['未達門檻', 'FLOWER100', 799, '800']
  ])('拒絕%s', (_label, code, subtotal, message) => {
    const result = applyCoupon({ subtotal, code });

    expect(result).toMatchObject({ code: null, discount: 0 });
    expect(result.error).toContain(message);
  });

  it.each([-1, NaN, '800'])('拒絕無效的小計：%j', subtotal => {
    expect(() => applyCoupon({ subtotal, code: 'FLOWER100' })).toThrow(TypeError);
  });

  it('規則不可在執行時被修改', () => {
    expect(Object.isFrozen(COUPONS)).toBe(true);
    expect(Object.values(COUPONS).every(Object.isFrozen)).toBe(true);
  });
});
