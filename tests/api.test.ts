import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Store } from '../server/database';
import { createApp } from '../server/app';
let store: Store;
let app: ReturnType<typeof createApp>;
beforeEach(() => {
  store = new Store(':memory:');
  app = createApp(store);
});
afterEach(() => store.close());
const f = {
  date: '2024-06-01',
  flightNumber: 'CA1234',
  airline: 'CA',
  origin: 'PEK',
  destination: 'HND',
};
it('serves CRUD, validation and conflict responses', async () => {
  const created = await request(app).post('/api/flights').send(f).expect(201);
  await request(app).post('/api/flights').send(f).expect(409);
  await request(app)
    .post('/api/flights')
    .send({ ...f, date: '2024-02-30' })
    .expect(400);
  await request(app)
    .put(`/api/flights/${created.body.id}`)
    .send({ ...f, aircraft: 'Boeing 737' })
    .expect(200);
  const dashboard = await request(app)
    .get('/api/dashboard?status=completed&country=JP')
    .expect(200);
  expect(dashboard.body.summary.totalFlights).toBe(1);
  expect(dashboard.body.flights[0].aircraft).toBe('Boeing 737');
  await request(app).delete(`/api/flights/${created.body.id}`).expect(204);
  await request(app).get(`/api/flights/${created.body.id}`).expect(404);
});
it('requires preview before import, rejects replay, and exports the same filter', async () => {
  const csv = '日期,航空公司,航班号,出发机场,到达机场\n2024-06-01,CA,CA1234,PEK,HND';
  const preview = await request(app)
    .post('/api/imports/preview')
    .attach('file', Buffer.from(csv), 'flights.csv')
    .expect(200);
  expect(store.all()).toHaveLength(0);
  await request(app).post('/api/imports/commit').send({ token: preview.body.token }).expect(200);
  await request(app).post('/api/imports/commit').send({ token: preview.body.token }).expect(400);
  const exported = await request(app).get('/api/export?format=csv&country=US').expect(200);
  expect(exported.text).not.toContain('CA1234');
  await request(app).get('/api/export?format=exe').expect(400);
});
it('rejects cross-site requests and DNS rebinding hostnames', async () => {
  await request(app).post('/api/flights').set('Origin', 'https://example.com').send(f).expect(403);
  await request(app).get('/api/dashboard').set('Host', 'example.com').expect(403);
  expect(store.all()).toHaveLength(0);
});
it('only the local launcher can stop a managed service', async () => {
  const stop = vi.fn();
  const managed = createApp(store, undefined, {
    token: 'synthetic-token',
    database: '/example/flights.sqlite',
    stop,
  });
  await request(app).post('/api/local-service').expect(404);
  await request(managed).get('/api/local-service').expect(403);
  await request(managed).post('/api/local-service').expect(403);
  await request(managed)
    .post('/api/local-service')
    .set('Authorization', 'Bearer synthetic-token')
    .set('Origin', 'https://example.com')
    .expect(403);
  expect(stop).not.toHaveBeenCalled();
  await request(managed)
    .get('/api/local-service')
    .set('Authorization', 'Bearer synthetic-token')
    .expect(200, { database: '/example/flights.sqlite' });
  await request(managed)
    .post('/api/local-service')
    .set('Authorization', 'Bearer synthetic-token')
    .expect(202);
  expect(stop).toHaveBeenCalledOnce();
});
