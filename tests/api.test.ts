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
it('groups known aircraft models without changing recorded variants or filter totals', async () => {
  const variants = [
    'Boeing B737 MAX8',
    'Boeing 737 89P(WL)',
    'boeing B737 NG 89L/W',
    'Airbus A321 231(SL)',
    'Airbus A321neo',
    'Airbus A320 214',
    'Embraer ERJ-145 LR',
    'Embraer ERJ-145 XR',
    'B38M',
    '',
    'Airbus A321 231(SL)',
    'Boeing 777 39LER',
  ];
  for (const [index, aircraft] of variants.entries()) {
    await request(app)
      .post('/api/flights')
      .send({ ...f, flightNumber: `CA${2000 + index}`, aircraft })
      .expect(201);
  }
  await request(app)
    .post('/api/flights')
    .send({ ...f, status: 'planned', aircraft: 'Airbus A321 231' })
    .expect(201);
  const completed = await request(app).get('/api/dashboard?status=completed').expect(200);
  const { aircraft, aircraftModel } = completed.body.summary.breakdowns;
  expect(completed.body.summary.totalFlights).toBe(12);
  expect(aircraft.map((row: { label: string }) => row.label)).toEqual(
    expect.arrayContaining(variants.map((variant) => variant || '未知')),
  );
  const expectedModels = [
    { label: 'Airbus A321', count: 3 },
    { label: 'Boeing B737', count: 3 },
    { label: 'Embraer ERJ-145', count: 2 },
    { label: 'Airbus A320', count: 1 },
    { label: 'B38M', count: 1 },
    { label: 'Boeing B777', count: 1 },
    { label: '未知', count: 1 },
  ];
  expect(aircraftModel).toEqual(
    expectedModels.map((model) => ({ ...model, percent: (model.count / variants.length) * 100 })),
  );
  const selected = await request(app)
    .get('/api/dashboard')
    .query({ aircraft: variants[0] })
    .expect(200);
  expect(selected.body.flights[0].aircraft).toBe(variants[0]);
  expect(selected.body.summary.breakdowns.aircraftModel).toEqual([
    { label: 'Boeing B737', count: 1, percent: 100 },
  ]);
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
