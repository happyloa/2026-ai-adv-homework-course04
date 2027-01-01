const { app, request, registerUser, getAdminToken } = require('./setup');
const db = require('../src/database');

describe('Order list filter and pagination', () => {
  let token;
  let orderIds; // oldest first

  const list = (query = '', as = token) =>
    request(app).get(`/api/orders${query}`).set('Authorization', `Bearer ${as}`);
  const idsOf = res => res.body.data.orders.map(order => order.id);

  async function createOrder(as, productId) {
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${as}`)
      .send({ productId, quantity: 1 });
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${as}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
        shippingMethod: 'home_delivery',
        isRemoteArea: false,
        isExpress: false
      });
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  function pay(orderId, action) {
    return request(app)
      .patch(`/api/orders/${orderId}/pay`)
      .set('Authorization', `Bearer ${token}`)
      .send({ action });
  }

  beforeAll(async () => {
    const adminToken = await getAdminToken();
    const product = await request(app)
      .post('/api/admin/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '訂單列表測試商品', price: 100, stock: 100 });
    const productId = product.body.data.id;

    ({ token } = await registerUser());
    orderIds = [];
    for (let i = 0; i < 12; i++) {
      orderIds.push(await createOrder(token, productId));
    }
    await pay(orderIds[0], 'success');
    await pay(orderIds[1], 'success');
    await pay(orderIds[2], 'fail');

    const { token: otherToken } = await registerUser();
    await createOrder(otherToken, productId);
  });

  it('should return the first 10 orders, newest first, by default', async () => {
    const res = await list();

    expect(res.status).toBe(200);
    expect(res.body.error).toBeNull();
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 10, total: 12, totalPages: 2 });
    expect(idsOf(res)).toEqual([...orderIds].reverse().slice(0, 10));
  });

  it('should page through every order without repeats or gaps', async () => {
    const pages = [await list('?page=1&limit=5'), await list('?page=2&limit=5'), await list('?page=3&limit=5')];

    expect(pages.map(res => res.body.data.orders.length)).toEqual([5, 5, 2]);
    expect(pages.flatMap(idsOf)).toEqual([...orderIds].reverse());
    expect(pages[2].body.data.pagination).toEqual({ page: 3, limit: 5, total: 12, totalPages: 3 });
  });

  it.each(['99', '99999999999999999999'])('should return an empty page for page=%s', async page => {
    const res = await list(`?page=${page}`);

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toEqual([]);
    expect(res.body.data.pagination).toMatchObject({ page: Number(page), total: 12, totalPages: 2 });
  });

  it('should sort by creation time and return at most 50 orders', async () => {
    const { token: memberToken, user } = await registerUser();
    const insert = db.prepare(
      `INSERT INTO orders (id, order_no, user_id, recipient_name, recipient_email,
                           recipient_address, subtotal, total_amount, created_at)
       VALUES (?, ?, ?, '測試收件人', 'recipient@example.com', '台北市', 100, 220, ?)`
    );
    // Insert the newest order first, so insertion order is the opposite of creation time
    const newestFirst = Array.from({ length: 51 }, (_, i) => `${user.id}-${i}`);
    newestFirst.forEach((id, i) => {
      insert.run(id, id, user.id, `2026-01-01 00:00:${String(50 - i).padStart(2, '0')}`);
    });

    const first = await list('?limit=100', memberToken);
    const second = await list('?limit=100&page=2', memberToken);

    expect(idsOf(first)).toEqual(newestFirst.slice(0, 50));
    expect(idsOf(second)).toEqual(newestFirst.slice(50));
    expect(first.body.data.pagination).toEqual({ page: 1, limit: 50, total: 51, totalPages: 2 });
  });

  it.each([
    ['paid', 2],
    ['failed', 1],
    ['pending', 9]
  ])('should filter by status %s and count only the matches', async (status, total) => {
    const res = await list(`?status=${status}&limit=1`);

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toHaveLength(1);
    expect(res.body.data.orders[0].status).toBe(status);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 1, total, totalPages: total });
  });

  it.each([['50', 50], ['51', 50], ['99999999999999999999', 50]])('should treat limit=%s as %i', async (limit, expected) => {
    const res = await list(`?limit=${limit}`);

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.limit).toBe(expected);
  });

  it.each([
    'status=unknown', 'status=', 'status=paid&status=failed',
    'page=0', 'page=-1', 'page=1.5', 'page=abc', 'page=', 'page=1&page=2',
    'limit=0', 'limit=-1', 'limit=5x'
  ])('should reject ?%s', async query => {
    const res = await list(`?${query}`);

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error', 'VALIDATION_ERROR');
  });

  it('should return an empty list for a member without orders', async () => {
    const { token: newToken } = await registerUser();
    const res = await list('', newToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      orders: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 }
    });
  });
});
