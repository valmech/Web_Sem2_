import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { createApiServer } from './server.mjs';

const editor = { 'X-Demo-Role': 'editor' };
async function open(variant = 1) {
  const server = createApiServer({ variant });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  return {
    port,
    async call(path, { method = 'GET', body, headers = {}, raw } = {}) {
      const payload = raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body);
      const response = await fetch('http://127.0.0.1:' + port + path, {
        method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: payload,
      });
      const text = await response.text();
      return { status: response.status, data: text ? JSON.parse(text) : null, headers: response.headers };
    },
    async close() {
      await new Promise((resolve, reject) => {
        server.close(err => err ? reject(err) : resolve());
        server.closeAllConnections();
      });
    },
  };
}
async function fixture(t, variant = 1) {
  const api = await open(variant);
  t.after(() => api.close());
  return api;
}
const successful = (result, status = 200) => { assert.equal(result.status, status, JSON.stringify(result.data)); return result.data; };
function failure(result, status, code) {
  assert.equal(result.status, status, JSON.stringify(result.data));
  assert.equal(typeof result.data.error.message, 'string');
  if (code) assert.equal(result.data.error.code, code);
}
function newResource(base, overrides = {}) {
  const { id, version, ...body } = base;
  return { ...body, title: 'Новий навчальний ресурс', ...overrides };
}
const booking = (resourceId = 'res-03', quantity = 2) => ({ resourceId, quantity, customerCode: 'DEMO-CHECK' });

test('01. All 20 variants expose the exact M1 details and a valid 3/24/8 seed with conserved availability', async () => {
  const fieldNames = [
    ['departureDate', 'durationDays'], ['sku', 'brand'], ['startsAt', 'ageRating'], ['isbn', 'publicationYear'],
    ['startDate', 'durationHours'], ['startsAt', 'durationMinutes'], ['startsAt', 'durationMinutes'], ['startsAt', 'speakerName'],
    ['departsAt', 'busCode'], ['stayDate', 'maxGuestsPerRoom'], ['rentalDate', 'brand'], ['startsAt', 'durationHours'],
    ['startsAt', 'durationMinutes'], ['startsAt', 'durationMinutes'], ['serviceDate', 'calories'], ['color', 'stemCount'],
    ['brand', 'weightGrams'], ['brand', 'model'], ['startsAt', 'difficulty'], ['startsAt', 'city'],
  ];
  const initialCapacity = [0, 1, 8, 12, 20, 5, 16, 10, 12, 18, 7, 4];
  for (let variant = 1; variant <= 20; variant++) {
    const api = await open(variant);
    try {
      const meta = successful(await api.call('/api/meta'));
      assert.equal(meta.variant, variant);
      assert.deepEqual(meta.fields.map(field => field.name), fieldNames[variant - 1]);
      const categories = successful(await api.call('/api/categories')).items;
      const resources = successful(await api.call('/api/resources?pageSize=100')).items;
      const requests = successful(await api.call('/api/requests?pageSize=100')).items;
      assert.equal(categories.length, 3); assert.equal(resources.length, 24); assert.equal(requests.length, 8);
      assert(resources.some(row => row.available === 0)); assert(resources.some(row => row.available === 1));
      for (const row of resources) {
        assert.deepEqual(Object.keys(row.details).sort(), fieldNames[variant - 1].slice().sort());
        assert(categories.some(category => category.id === row.categoryId));
        assert(Number.isSafeInteger(row.priceMinor) && row.priceMinor >= 0);
        assert(Number.isSafeInteger(row.available) && row.available >= 0);
        assert(new Set(row.tags.map(tag => tag.toLowerCase())).size === row.tags.length);
        const held = requests.filter(request => request.resourceId === row.id && request.status === 'Active').reduce((sum, request) => sum + request.quantity, 0);
        const index = Number(row.id.slice(4)) - 1;
        assert.equal(row.available + held, initialCapacity[index % initialCapacity.length]);
        for (const field of meta.fields) {
          const value = row.details[field.name];
          if (field.type === 'integer') { assert(Number.isSafeInteger(value)); if (field.min !== undefined) assert(value >= field.min && value <= field.max); }
          else assert.equal(typeof value, 'string');
          if (field.enum) assert(field.enum.includes(value));
          if (field.minLength !== undefined) assert(value.length >= field.minLength && value.length <= field.maxLength);
          if (field.type === 'date') assert.match(value, /^\d{4}-\d{2}-\d{2}$/);
          if (field.type === 'datetime') assert.match(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
        }
      }
      for (const row of requests) {
        assert.equal(row.totalMinor, row.quantity * row.unitPriceMinor);
        assert(resources.some(resource => resource.id === row.resourceId));
      }
      const summary = successful(await api.call('/api/summary'));
      assert.equal(summary.activeRequestCount, 6); assert.equal(summary.cancelledRequestCount, 2);
      assert.equal(summary.reservedUnits, 9);
    } finally { await api.close(); }
  }
});

test('02. Resource filters combine, pagination is stable, details field filters and UTC date bounds work', async t => {
  const api = await fixture(t, 3);
  const all = successful(await api.call('/api/resources?pageSize=100')).items;
  const result = successful(await api.call('/api/resources?categoryId=cat-01&minAvailable=2&minPriceMinor=0&maxPriceMinor=100000&sort=priceAsc&pageSize=2'));
  const expected = all.filter(row => row.categoryId === 'cat-01' && row.available >= 2 && row.priceMinor <= 100000).sort((a, b) => a.priceMinor - b.priceMinor || a.id.localeCompare(b.id));
  assert.equal(result.total, expected.length); assert.deepEqual(result.items, expected.slice(0, 2));
  assert.deepEqual(successful(await api.call('/api/resources?page=999&pageSize=2')).items, []);
  const age = successful(await api.call('/api/resources?field=ageRating&value=12&pageSize=100')).items;
  assert(age.length > 0 && age.every(row => row.details.ageRating === 12));
  const base = all[0];
  const created = successful(await api.call('/api/resources', { method: 'POST', headers: editor, body: newResource(base, { details: { startsAt: '2026-12-02T00:30:00+02:00', ageRating: 6 } }) }), 201);
  assert.equal(created.details.startsAt, '2026-12-01T22:30:00.000Z');
  const day = successful(await api.call('/api/resources?dateFrom=2026-12-01&dateTo=2026-12-01&sort=dateAsc&pageSize=100')).items;
  assert(day.some(row => row.id === created.id));
  assert(day.every(row => row.details.startsAt.startsWith('2026-12-01')));
  failure(await api.call('/api/resources?field=ageRating'), 400);
  failure(await api.call('/api/resources?field=notAField&value=x'), 400);
  const shop = await fixture(t, 2);
  failure(await shop.call('/api/resources?dateFrom=2026-12-01'), 400, 'UNSUPPORTED_FILTER');
  failure(await shop.call('/api/resources?sort=dateAsc'), 400, 'UNSUPPORTED_FILTER');
  const branded = successful(await shop.call('/api/resources?field=brand&value=' + encodeURIComponent('альфа') + '&pageSize=100')).items;
  assert(branded.length > 0 && branded.every(row => row.details.brand.toLowerCase().includes('альфа')));
});

test('03. Editor CRUD validates roles and uses expectedVersion without accepting stale writes', async t => {
  const api = await fixture(t);
  const source = successful(await api.call('/api/resources/res-03'));
  const body = newResource(source, { tags: ['  Навчання  ', 'UI'] });
  failure(await api.call('/api/resources', { method: 'POST', body }), 403, 'DEMO_ROLE_REQUIRED');
  const created = successful(await api.call('/api/resources', { method: 'POST', body, headers: editor }), 201);
  assert.deepEqual(created.tags, ['Навчання', 'UI']); assert.equal(created.version, 1);
  const updated = successful(await api.call('/api/resources/' + created.id, { method: 'PATCH', headers: editor, body: { expectedVersion: 1, title: 'Змінена назва' } }));
  assert.equal(updated.version, 2); assert.equal(updated.title, 'Змінена назва');
  failure(await api.call('/api/resources/' + created.id, { method: 'PATCH', headers: editor, body: { expectedVersion: 1, title: 'Застаріле збереження' } }), 409, 'VERSION_CONFLICT');
  assert.equal(successful(await api.call('/api/resources/' + created.id)).title, 'Змінена назва');
  failure(await api.call('/api/resources/' + created.id, { method: 'PATCH', headers: editor, body: { title: 'Без версії' } }), 400);
});

test('04. Resource validation rejects wrong dates, enums, number types, unknown fields, duplicate tags and duplicate SKU', async t => {
  const api = await fixture(t);
  const base = successful(await api.call('/api/resources/res-03'));
  const invalid = [
    { priceMinor: -1 }, { priceMinor: 1.5 }, { priceMinor: '100' }, { available: 10001 },
    { tags: ['React', ' react '] }, { tags: [''] }, { tags: Array(6).fill('тег') },
    { details: { departureDate: '2026-02-30', durationDays: 10 } },
    { details: { departureDate: '2026-12-01', durationDays: 61 } },
    { details: { departureDate: '2026-12-01', durationDays: 10, unknown: true } },
    { categoryId: 'cat-99' }, { unknown: 'value' },
  ];
  for (const bad of invalid) failure(await api.call('/api/resources', { method: 'POST', headers: editor, body: newResource(base, bad) }), 400);
  assert.equal(successful(await api.call('/api/resources?pageSize=100')).total, 24);
  const cinema = await fixture(t, 3);
  const session = successful(await cinema.call('/api/resources/res-03'));
  failure(await cinema.call('/api/resources', { method: 'POST', headers: editor, body: newResource(session, { details: { startsAt: '2026-12-01T10:00:00', ageRating: 12 } }) }), 400);
  failure(await cinema.call('/api/resources', { method: 'POST', headers: editor, body: newResource(session, { details: { startsAt: '2026-12-01T10:00:00Z', ageRating: 21 } }) }), 400);
  const shop = await fixture(t, 2);
  const product = successful(await shop.call('/api/resources/res-03'));
  failure(await shop.call('/api/resources', { method: 'POST', headers: editor, body: newResource(product, { details: { ...product.details, sku: product.details.sku.toLowerCase() } }) }), 400);
});

test('05. Concurrent reservations cannot oversell the last available unit', async t => {
  const api = await fixture(t);
  assert.equal(successful(await api.call('/api/resources/res-02')).available, 1);
  const attempts = await Promise.all(['parallel-001', 'parallel-002'].map(key => api.call('/api/requests', { method: 'POST', headers: { 'Idempotency-Key': key }, body: booking('res-02', 1) })));
  assert.deepEqual(attempts.map(row => row.status).sort(), [201, 409]);
  failure(attempts.find(row => row.status === 409), 409, 'INSUFFICIENT_AVAILABILITY');
  assert.equal(successful(await api.call('/api/resources/res-02')).available, 0);
  assert.equal(successful(await api.call('/api/requests?pageSize=100')).total, 9);
});

test('06. Idempotency prevents duplicate reservations and rejects reusing the key for another payload', async t => {
  const api = await fixture(t);
  const before = successful(await api.call('/api/resources/res-03'));
  const headers = { 'Idempotency-Key': 'same-attempt-001' };
  const attempts = await Promise.all([api.call('/api/requests', { method: 'POST', headers, body: booking() }), api.call('/api/requests', { method: 'POST', headers, body: { customerCode: 'DEMO-CHECK', quantity: 2, resourceId: 'res-03' } })]);
  assert.deepEqual(attempts.map(row => row.status).sort(), [200, 201]);
  assert.equal(attempts[0].data.id, attempts[1].data.id);
  assert.equal(successful(await api.call('/api/resources/res-03')).available, before.available - 2);
  assert.equal(successful(await api.call('/api/requests')).total, 9);
  failure(await api.call('/api/requests', { method: 'POST', headers, body: booking('res-03', 3) }), 409, 'IDEMPOTENCY_CONFLICT');
  failure(await api.call('/api/requests', { method: 'POST', body: booking() }), 400, 'IDEMPOTENCY_KEY_REQUIRED');
});

test('07. Cancellation returns units only once; replay after cancellation does not create a new reservation', async t => {
  const api = await fixture(t);
  const before = successful(await api.call('/api/resources/res-03'));
  const headers = { 'Idempotency-Key': 'cancel-attempt-001' };
  const created = successful(await api.call('/api/requests', { method: 'POST', headers, body: booking() }), 201);
  const first = successful(await api.call('/api/requests/' + created.id + '/cancel', { method: 'POST' }));
  assert.equal(first.status, 'Cancelled');
  const returned = successful(await api.call('/api/resources/res-03'));
  assert.equal(returned.available, before.available); assert.equal(returned.version, before.version + 2);
  successful(await api.call('/api/requests/' + created.id + '/cancel', { method: 'POST', body: {} }));
  assert.deepEqual(successful(await api.call('/api/resources/res-03')), returned);
  const replay = successful(await api.call('/api/requests', { method: 'POST', headers, body: booking() }));
  assert.equal(replay.id, created.id); assert.equal(replay.status, 'Cancelled');
  assert.deepEqual(successful(await api.call('/api/resources/res-03')), returned);
});

test('08. Request price is a server-side snapshot; request validation cannot inject price or illegal quantity', async t => {
  const api = await fixture(t);
  const headers = { 'Idempotency-Key': 'price-attempt-001' };
  const created = successful(await api.call('/api/requests', { method: 'POST', headers, body: booking() }), 201);
  const resource = successful(await api.call('/api/resources/res-03'));
  successful(await api.call('/api/resources/res-03', { method: 'PATCH', headers: editor, body: { expectedVersion: resource.version, priceMinor: 99999 } }));
  const stored = successful(await api.call('/api/requests/' + created.id));
  assert.equal(stored.unitPriceMinor, created.unitPriceMinor); assert.equal(stored.totalMinor, created.totalMinor);
  const summary = successful(await api.call('/api/summary'));
  const all = successful(await api.call('/api/requests?pageSize=100')).items;
  assert.equal(summary.activeAmountMinor, all.filter(row => row.status === 'Active').reduce((sum, row) => sum + row.totalMinor, 0));
  for (const override of [{ quantity: 0 }, { quantity: 1.5 }, { quantity: '2' }, { quantity: 10001 }, { resourceId: 'res-9999' }, { customerCode: 'справжнє ім’я' }, { unitPriceMinor: 1 }]) {
    failure(await api.call('/api/requests', { method: 'POST', headers: { 'Idempotency-Key': 'invalid-attempt-001' }, body: { ...booking(), ...override } }), 400);
  }
});

test('09. Archiving never bypasses active reservations and repeated archive is stable', async t => {
  const api = await fixture(t);
  const active = successful(await api.call('/api/resources/res-03'));
  failure(await api.call('/api/resources/res-03', { method: 'DELETE', headers: editor }), 409, 'ACTIVE_REQUESTS');
  failure(await api.call('/api/resources/res-03', { method: 'PATCH', headers: editor, body: { expectedVersion: active.version, isActive: false } }), 409, 'ACTIVE_REQUESTS');
  const archived = successful(await api.call('/api/resources/res-01', { method: 'DELETE', headers: editor }));
  assert.equal(archived.isActive, false);
  assert.deepEqual(successful(await api.call('/api/resources/res-01', { method: 'DELETE', headers: editor })), archived);
  assert.equal(successful(await api.call('/api/resources?pageSize=100')).total, 23);
  assert.equal(successful(await api.call('/api/resources?includeInactive=true&pageSize=100')).total, 24);
  failure(await api.call('/api/requests', { method: 'POST', headers: { 'Idempotency-Key': 'archive-attempt-001' }, body: booking('res-01', 1) }), 409, 'RESOURCE_ARCHIVED');
});

test('10. GET faults and delay are reproducible and cannot happen after a mutation', async t => {
  const api = await fixture(t);
  const before = successful(await api.call('/api/summary'));
  const started = performance.now();
  successful(await api.call('/api/resources?delayMs=90'));
  assert(performance.now() - started >= 70);
  failure(await api.call('/api/resources?fail=500'), 500, 'DEMO_FAILURE');
  assert.deepEqual(successful(await api.call('/api/summary')), before);
  failure(await api.call('/api/requests?fail=500', { method: 'POST', headers: { 'Idempotency-Key': 'fault-attempt-001' }, body: booking() }), 400, 'UNKNOWN_QUERY');
  assert.deepEqual(successful(await api.call('/api/summary')), before);
  failure(await api.call('/api/resources?delayMs=3001'), 400);
  failure(await api.call('/api/resources?fail=400'), 400);
});

test('11. Local CORS, strict errors, malformed input and body limits are enforced', async t => {
  const api = await fixture(t);
  const local = await api.call('/api/meta', { headers: { Origin: 'http://localhost:5173' } });
  successful(local); assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  failure(await api.call('/api/meta', { headers: { Origin: 'https://example.com' } }), 403, 'ORIGIN_NOT_ALLOWED');
  failure(await api.call('/api/meta', { headers: { Origin: 'http://localhost.evil.test:5173' } }), 403, 'ORIGIN_NOT_ALLOWED');
  const preflight = await api.call('/api/resources', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:4200', 'Access-Control-Request-Method': 'PATCH' } });
  assert.equal(preflight.status, 204);
  assert(preflight.headers.get('access-control-allow-headers').includes('Idempotency-Key'));
  const badHost = await new Promise((resolve, reject) => {
    const req = httpRequest({ hostname: '127.0.0.1', port: api.port, path: '/api/meta', headers: { Host: 'remote.example:4000' } }, res => { let text = ''; res.on('data', data => { text += data; }); res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(text) })); });
    req.on('error', reject); req.end();
  });
  failure(badHost, 403, 'LOCAL_HOST_REQUIRED');
  failure(await api.call('/api/resources?page=1&page=2'), 400, 'DUPLICATE_QUERY');
  failure(await api.call('/api/resources?unknown=x'), 400, 'UNKNOWN_QUERY');
  failure(await api.call('/api/resources/res-9999'), 404, 'NOT_FOUND');
  failure(await api.call('/api/resources/nope'), 400, 'INVALID_ID');
  failure(await api.call('/api/resources', { method: 'PUT' }), 405, 'METHOD_NOT_ALLOWED');
  failure(await api.call('/api/_demo/reset'), 405, 'METHOD_NOT_ALLOWED');
  failure(await api.call('/api/resources', { method: 'POST', headers: editor, raw: 'not json' }), 415, 'JSON_REQUIRED');
  failure(await api.call('/api/resources', { method: 'POST', headers: { ...editor, 'Content-Type': 'application/json' }, raw: '{broken' }), 400, 'INVALID_JSON');
  failure(await api.call('/api/resources', { method: 'POST', headers: editor, body: { huge: 'x'.repeat(40000) } }), 413, 'BODY_TOO_LARGE');
});

test('12. Reset is explicit, editor-only, restores the same variant and clears idempotency keys', async t => {
  const api = await fixture(t, 20);
  const before = successful(await api.call('/api/resources/res-03'));
  const headers = { 'Idempotency-Key': 'reset-attempt-001' };
  successful(await api.call('/api/requests', { method: 'POST', headers, body: booking() }), 201);
  failure(await api.call('/api/_demo/reset', { method: 'POST' }), 403, 'DEMO_ROLE_REQUIRED');
  assert.equal(successful(await api.call('/api/requests')).total, 9);
  const reset = successful(await api.call('/api/_demo/reset', { method: 'POST', headers: editor, body: {} }));
  assert.equal(reset.variant, 20);
  assert.equal(successful(await api.call('/api/requests')).total, 8);
  assert.deepEqual(successful(await api.call('/api/resources/res-03')), before);
  successful(await api.call('/api/requests', { method: 'POST', headers, body: booking('res-03', 1) }), 201);
});
