// Допоміжний локальний API. Готового React/Angular-рішення тут немає.
// Стан існує лише в пам'яті одного процесу. X-Demo-Role не є авторизацією.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const variants = JSON.parse(readFileSync(new URL('./variant_descriptors.json', import.meta.url), 'utf8'));
export const limits = Object.freeze({
  priceMinor: 100000000, capacity: 10000, quantity: 10000,
  resources: 1000, requests: 10000, bodyBytes: 32768,
  pageSize: 100, delayMs: 3000,
});
const commonGet = ['delayMs', 'fail'];
const resourceKeys = ['categoryId', 'title', 'description', 'priceMinor', 'available', 'isActive', 'tags', 'details'];
const resourceIdPattern = /^res-\d{2,6}$/;
const requestIdPattern = /^req-\d{6}$/;
const categoryIdPattern = /^cat-\d{2}$/;
const has = (object, key) => Object.hasOwn(object, key);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const copy = value => structuredClone(value);
const lower = value => String(value).toLocaleLowerCase('uk-UA');
const pad = (value, length = 2) => String(value).padStart(length, '0');

class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}
const error = (status, code, message, fields) => { throw new ApiError(status, code, message, fields); };
function fieldsError(fields) {
  if (Object.keys(fields).length) error(400, 'VALIDATION_ERROR', 'Перевірте поля запиту.', fields);
}
function assertObject(value) {
  if (!isObject(value)) error(400, 'INVALID_BODY', 'Body повинен бути JSON-об’єктом.');
}
function knownBody(body, allowed) {
  assertObject(body);
  const unknown = Object.keys(body).filter(key => !allowed.includes(key));
  if (unknown.length) error(400, 'UNKNOWN_FIELD', 'Невідомі поля body.', Object.fromEntries(unknown.map(key => [key, 'Поле не передбачено контрактом.'])));
}
function numberValue(value, name, min, max, fields) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fields[name] = 'Потрібне ціле число від ' + min + ' до ' + max + '.';
  }
  return value;
}
function textValue(value, name, min, max, fields) {
  if (typeof value !== 'string') {
    fields[name] = 'Потрібен текст.';
    return '';
  }
  const result = value.trim();
  const length = Array.from(result).length;
  if (length < min || length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result)) {
    fields[name] = 'Довжина після trim: від ' + min + ' до ' + max + ' символів, без керівних символів.';
  }
  return result;
}
function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === '0000') return null;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}
function utcDateTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|([+-])(\d{2}):(\d{2}))$/);
  if (!match || !calendarDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4]) > 59) return null;
  if (match[6] !== 'Z' && (Number(match[8]) > 14 || Number(match[9]) > 59 || (Number(match[8]) === 14 && Number(match[9]) !== 0))) return null;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.getUTCFullYear() < 1 || instant.getUTCFullYear() > 9999) return null;
  return instant.toISOString();
}
function detailValue(value, schema, path, fields) {
  if (schema.type === 'integer') {
    numberValue(value, path, schema.min ?? 0, schema.max ?? limits.capacity, fields);
    if (schema.enum && !schema.enum.includes(value)) fields[path] = 'Дозволені значення: ' + schema.enum.join(', ') + '.';
    return value;
  }
  if (schema.type === 'enum') {
    if (!schema.enum.includes(value)) fields[path] = 'Дозволені значення: ' + schema.enum.join(', ') + '.';
    return value;
  }
  if (schema.type === 'date' || schema.type === 'datetime') {
    const result = schema.type === 'date' ? calendarDate(value) : utcDateTime(value);
    if (!result) fields[path] = schema.type === 'date' ? 'Потрібна календарна дата YYYY-MM-DD.' : 'Потрібен ISO DateTime із секундами та Z або offset.';
    return result;
  }
  return textValue(value, path, schema.minLength ?? 1, schema.maxLength ?? 120, fields);
}
function seedDetails(descriptor, index) {
  const date = '2026-12-' + pad(1 + index % 14);
  const sample = {
    sku: 'SKU-V' + pad(descriptor.variant) + '-' + pad(index + 1, 3),
    brand: ['Демо Альфа', 'Демо Бета', 'Демо Гамма'][index % 3],
    isbn: '9780000' + pad(descriptor.variant) + pad(index + 1, 4),
    speakerName: ['Олена Демо', 'Марко Приклад', 'Ірина Навчальна'][index % 3],
    busCode: 'BUS-' + pad(index % 6 + 1),
    color: ['білий', 'жовтий', 'червоний'][index % 3],
    model: 'Навчальна модель ' + pad(index + 1),
    city: ['Одеса', 'Львів', 'Київ'][index % 3],
  };
  return Object.fromEntries(descriptor.fields.map(field => {
    let value;
    if (field.enum) value = field.enum[index % field.enum.length];
    else if (field.type === 'date') value = date;
    else if (field.type === 'datetime') value = utcDateTime(date + 'T' + pad(9 + index % 3 * 3) + ':00:00+02:00');
    else if (field.type === 'integer') value = field.min + Math.floor((field.max - field.min) * (index % 24) / 23);
    else value = sample[field.name];
    return [field.name, value];
  }));
}
function createState(descriptor) {
  const categories = descriptor.categories.map((name, index) => ({ id: 'cat-' + pad(index + 1), name }));
  const capacities = [0, 1, 8, 12, 20, 5, 16, 10, 12, 18, 7, 4];
  const resources = Array.from({ length: 24 }, (_, index) => ({
    id: 'res-' + pad(index + 1), categoryId: categories[index % 3].id,
    title: descriptor.resourceLabel + ': ' + categories[index % 3].name + ' ' + pad(index + 1),
    description: 'Вигаданий навчальний запис ' + (index + 1) + '. Варіант ' + descriptor.variant + ': ' + descriptor.title + '.',
    priceMinor: index === 0 ? 0 : 3500 * (index + 1) + descriptor.variant * 100,
    available: capacities[index % capacities.length], isActive: true, version: 1,
    tags: index % 4 === 0 ? [] : ['навчальний', index % 2 ? 'популярний' : 'новинка'],
    details: seedDetails(descriptor, index),
  }));
  const requests = Array.from({ length: 8 }, (_, index) => {
    const resource = resources[index + 2];
    const quantity = 1 + index % 2;
    const status = index < 6 ? 'Active' : 'Cancelled';
    if (status === 'Active') { resource.available -= quantity; resource.version++; }
    return {
      id: 'req-' + pad(index + 1, 6), resourceId: resource.id, quantity, status,
      unitPriceMinor: resource.priceMinor, totalMinor: resource.priceMinor * quantity,
      customerCode: 'DEMO-' + pad(index + 1, 3),
      createdAt: '2026-11-01T08:' + pad(index) + ':00.000Z',
    };
  });
  return { categories, resources, requests, keys: new Map(), nextResource: 25, nextRequest: 9 };
}
function activeReserved(state, resourceId) {
  return state.requests.filter(row => row.resourceId === resourceId && row.status === 'Active').reduce((sum, row) => sum + row.quantity, 0);
}
function validateResource(body, state, descriptor, previous = null) {
  knownBody(body, previous ? [...resourceKeys, 'expectedVersion'] : resourceKeys);
  if (previous && !resourceKeys.some(key => has(body, key))) error(400, 'EMPTY_PATCH', 'Передайте хоча б одне змінюване поле.');
  const candidate = previous ? { ...previous, ...body } : { description: '', tags: [], isActive: true, ...body };
  const fields = {};
  const categoryId = textValue(candidate.categoryId, 'categoryId', 6, 6, fields);
  if (!categoryIdPattern.test(categoryId) || !state.categories.some(row => row.id === categoryId)) fields.categoryId = 'Потрібен ID існуючої категорії.';
  const title = textValue(candidate.title, 'title', 2, 120, fields);
  const description = textValue(candidate.description, 'description', 0, 2000, fields);
  const priceMinor = numberValue(candidate.priceMinor, 'priceMinor', 0, limits.priceMinor, fields);
  const available = numberValue(candidate.available, 'available', 0, limits.capacity, fields);
  if (typeof candidate.isActive !== 'boolean') fields.isActive = 'Потрібне boolean true або false.';
  let tags = [];
  if (!Array.isArray(candidate.tags) || candidate.tags.length > 5) fields.tags = 'Потрібен масив від 0 до 5 тегів.';
  else {
    tags = candidate.tags.map((tag, index) => textValue(tag, 'tags.' + index, 1, 24, fields));
    if (new Set(tags.map(tag => tag.toLowerCase())).size !== tags.length) fields.tags = 'Теги мають бути унікальними без урахування регістру.';
  }
  const details = {};
  if (!isObject(candidate.details)) fields.details = 'Потрібен об’єкт із двома полями варіанта.';
  else {
    const names = descriptor.fields.map(field => field.name);
    Object.keys(candidate.details).filter(name => !names.includes(name)).forEach(name => { fields['details.' + name] = 'Поле не належить цьому варіанту.'; });
    for (const schema of descriptor.fields) details[schema.name] = detailValue(candidate.details[schema.name], schema, 'details.' + schema.name, fields);
  }
  if (previous && Number.isSafeInteger(available) && available + activeReserved(state, previous.id) > limits.capacity) fields.available = 'Вільні одиниці разом з активними резервами перевищують 10000.';
  for (const schema of descriptor.fields.filter(field => field.unique)) {
    const value = details[schema.name];
    if (typeof value === 'string' && state.resources.some(row => row.id !== previous?.id && lower(row.details[schema.name]) === lower(value))) fields['details.' + schema.name] = 'Значення має бути унікальним у всьому каталозі.';
  }
  fieldsError(fields);
  if (previous && !candidate.isActive && activeReserved(state, previous.id) > 0) error(409, 'ACTIVE_REQUESTS', 'Спочатку скасуйте активні заявки цього ресурсу.');
  return { categoryId, title, description, priceMinor, available, isActive: candidate.isActive, tags, details };
}
function knownQuery(url, allowed) {
  for (const key of new Set(url.searchParams.keys())) {
    if (!allowed.includes(key)) error(400, 'UNKNOWN_QUERY', 'Невідомий query parameter.', { [key]: 'Параметр не підтримується.' });
    if (url.searchParams.getAll(key).length !== 1) error(400, 'DUPLICATE_QUERY', 'Query parameter не можна дублювати.', { [key]: 'Передайте одне значення.' });
  }
}
function queryInteger(url, key, min, max, fallback) {
  const value = url.searchParams.get(key);
  if (value === null) return fallback;
  if (!/^(0|[1-9]\d*)$/.test(value)) error(400, 'INVALID_QUERY', 'Потрібен цілий query parameter.', { [key]: 'Допустимі лише невід’ємні цілі числа.' });
  const fields = {};
  const parsed = numberValue(Number(value), key, min, max, fields);
  fieldsError(fields);
  return parsed;
}
function queryText(url, key, max = 120) {
  if (!url.searchParams.has(key)) return null;
  const fields = {};
  const value = textValue(url.searchParams.get(key), key, 0, max, fields);
  fieldsError(fields);
  return value;
}
function paginated(items, url) {
  const page = queryInteger(url, 'page', 1, 1000000, 1);
  const pageSize = queryInteger(url, 'pageSize', 1, limits.pageSize, 10);
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
}
function lookup(state, collection, id, pattern) {
  if (!pattern.test(id)) error(400, 'INVALID_ID', 'Некоректний формат ID.');
  const item = state[collection].find(row => row.id === id);
  if (!item) error(404, 'NOT_FOUND', 'Запис не знайдено.');
  return item;
}
function listResources(state, descriptor, url) {
  knownQuery(url, [...commonGet, 'q', 'categoryId', 'minPriceMinor', 'maxPriceMinor', 'minAvailable', 'dateFrom', 'dateTo', 'extra', 'field', 'value', 'sort', 'page', 'pageSize', 'includeInactive']);
  const q = queryText(url, 'q');
  const extra = queryText(url, 'extra');
  const categoryId = queryText(url, 'categoryId', 6);
  if (categoryId !== null && !state.categories.some(row => row.id === categoryId)) error(400, 'INVALID_QUERY', 'Категорію не знайдено.', { categoryId: 'Оберіть існуючу категорію.' });
  const minPrice = queryInteger(url, 'minPriceMinor', 0, limits.priceMinor, 0);
  const maxPrice = queryInteger(url, 'maxPriceMinor', 0, limits.priceMinor, limits.priceMinor);
  const minAvailable = queryInteger(url, 'minAvailable', 0, limits.capacity, 0);
  if (minPrice > maxPrice) error(400, 'INVALID_QUERY', 'Мінімальна ціна перевищує максимальну.');
  const sort = url.searchParams.get('sort') ?? 'title';
  if (!['title', 'priceAsc', 'priceDesc', 'dateAsc'].includes(sort)) error(400, 'INVALID_QUERY', 'Невідоме сортування.');
  const inactive = url.searchParams.get('includeInactive') ?? 'false';
  if (!['true', 'false'].includes(inactive)) error(400, 'INVALID_QUERY', 'includeInactive має бути true або false.');
  let from = null, to = null;
  if (url.searchParams.has('dateFrom') || url.searchParams.has('dateTo') || sort === 'dateAsc') {
    if (!descriptor.dateField) error(400, 'UNSUPPORTED_FILTER', 'Цей варіант не має поля дати.');
    for (const key of ['dateFrom', 'dateTo']) {
      if (url.searchParams.has(key) && !calendarDate(url.searchParams.get(key))) error(400, 'INVALID_QUERY', 'Потрібна дата YYYY-MM-DD.', { [key]: 'Некоректна календарна дата.' });
    }
    from = url.searchParams.get('dateFrom'); to = url.searchParams.get('dateTo');
    if (from && to && from > to) error(400, 'INVALID_QUERY', 'dateFrom не може бути пізніше dateTo.');
  }
  let field = null, fieldValue = null;
  if (url.searchParams.has('field') !== url.searchParams.has('value')) error(400, 'INVALID_QUERY', 'field і value потрібно передавати разом.');
  if (url.searchParams.has('field')) {
    field = descriptor.fields.find(row => row.name === url.searchParams.get('field'));
    if (!field) error(400, 'INVALID_QUERY', 'field має бути точним ім’ям із meta.fields.');
    const raw = url.searchParams.get('value');
    const fields = {};
    if (field.type === 'string') fieldValue = textValue(raw, 'value', 1, 120, fields);
    else {
      const value = field.type === 'integer' && /^(0|[1-9]\d*)$/.test(raw) ? Number(raw) : raw;
      fieldValue = detailValue(value, field, 'value', fields);
    }
    fieldsError(fields);
  }
  const items = state.resources.filter(row => {
    if (inactive !== 'true' && !row.isActive) return false;
    if (categoryId && row.categoryId !== categoryId) return false;
    if (q && !lower(row.title + ' ' + row.description).includes(lower(q))) return false;
    if (row.priceMinor < minPrice || row.priceMinor > maxPrice || row.available < minAvailable) return false;
    if (extra && !Object.values(row.details).some(value => lower(value).includes(lower(extra)))) return false;
    const day = descriptor.dateField ? row.details[descriptor.dateField].slice(0, 10) : null;
    if ((from && day < from) || (to && day > to)) return false;
    if (field && (field.type === 'string' ? !lower(row.details[field.name]).includes(lower(fieldValue)) : row.details[field.name] !== fieldValue)) return false;
    return true;
  });
  items.sort((a, b) => {
    let difference = 0;
    if (sort === 'title') difference = a.title.localeCompare(b.title, 'uk');
    else if (sort === 'priceAsc') difference = a.priceMinor - b.priceMinor;
    else if (sort === 'priceDesc') difference = b.priceMinor - a.priceMinor;
    else difference = Date.parse(a.details[descriptor.dateField]) - Date.parse(b.details[descriptor.dateField]);
    return difference || a.id.localeCompare(b.id);
  });
  return paginated(items, url);
}
function listRequests(state, url) {
  knownQuery(url, [...commonGet, 'resourceId', 'status', 'customerCode', 'sort', 'page', 'pageSize']);
  const resourceId = queryText(url, 'resourceId', 12);
  if (resourceId !== null && !state.resources.some(row => row.id === resourceId)) error(400, 'INVALID_QUERY', 'Ресурс фільтра не знайдено.');
  const status = url.searchParams.get('status');
  if (status !== null && !['Active', 'Cancelled'].includes(status)) error(400, 'INVALID_QUERY', 'Невідомий статус заявки.');
  const customerCode = queryText(url, 'customerCode', 40);
  if (customerCode !== null && !/^[A-Za-z0-9_-]{2,40}$/.test(customerCode)) error(400, 'INVALID_QUERY', 'Некоректний customerCode.');
  const sort = url.searchParams.get('sort') ?? 'createdDesc';
  if (!['createdAsc', 'createdDesc'].includes(sort)) error(400, 'INVALID_QUERY', 'Невідоме сортування заявок.');
  const direction = sort === 'createdAsc' ? 1 : -1;
  const items = state.requests.filter(row => (!resourceId || row.resourceId === resourceId) && (!status || row.status === status) && (!customerCode || row.customerCode === customerCode));
  items.sort((a, b) => direction * (a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)));
  return paginated(items, url);
}
function summary(state) {
  const active = state.requests.filter(row => row.status === 'Active');
  return {
    resourceCount: state.resources.length,
    activeResourceCount: state.resources.filter(row => row.isActive).length,
    availableUnits: state.resources.filter(row => row.isActive).reduce((sum, row) => sum + row.available, 0),
    activeRequestCount: active.length,
    cancelledRequestCount: state.requests.filter(row => row.status === 'Cancelled').length,
    reservedUnits: active.reduce((sum, row) => sum + row.quantity, 0),
    activeAmountMinor: active.reduce((sum, row) => sum + row.totalMinor, 0),
  };
}
function meta(descriptor) {
  return {
    apiVersion: '1.0', variant: descriptor.variant, title: descriptor.title,
    labels: { category: descriptor.categoryLabel, resource: descriptor.resourceLabel, request: descriptor.requestLabel },
    unit: descriptor.unit, fields: descriptor.fields, dateField: descriptor.dateField,
    limits, seedBaseDate: '2026-12-01', timeZone: 'UTC',
    demoRole: 'X-Demo-Role: editor; лише демонстрація, заголовок підроблюваний',
    filters: { resources: ['q', 'categoryId', 'minPriceMinor', 'maxPriceMinor', 'minAvailable', 'dateFrom', 'dateTo', 'extra', 'field', 'value', 'sort', 'page', 'pageSize', 'includeInactive'], requests: ['resourceId', 'status', 'customerCode', 'sort', 'page', 'pageSize'], commonGet },
  };
}
function readEndpoint(state, descriptor, path, url) {
  if (path === '/api/resources') return listResources(state, descriptor, url);
  if (path === '/api/requests') return listRequests(state, url);
  knownQuery(url, commonGet);
  if (path === '/api/meta') return meta(descriptor);
  if (path === '/api/categories') return { items: state.categories };
  if (path === '/api/summary') return summary(state);
  const resource = path.match(/^\/api\/resources\/([^/]+)$/);
  if (resource) return lookup(state, 'resources', resource[1], resourceIdPattern);
  const request = path.match(/^\/api\/requests\/([^/]+)$/);
  if (request) return lookup(state, 'requests', request[1], requestIdPattern);
  if (path === '/api/_demo/reset' || /^\/api\/requests\/[^/]+\/cancel$/.test(path)) error(405, 'METHOD_NOT_ALLOWED', 'Цей маршрут потребує POST.');
  error(404, 'NOT_FOUND', 'Маршрут не знайдено.');
}
function requireEditor(req) {
  if (req.headers['x-demo-role'] !== 'editor') error(403, 'DEMO_ROLE_REQUIRED', 'Для навчальної операції передайте X-Demo-Role: editor. Це не справжня авторизація.');
}
function validateRequest(body, state) {
  knownBody(body, ['resourceId', 'quantity', 'customerCode']);
  const fields = {};
  const resourceId = textValue(body.resourceId, 'resourceId', 6, 10, fields);
  const resource = state.resources.find(row => row.id === resourceId);
  if (!resourceIdPattern.test(resourceId) || !resource) fields.resourceId = 'Потрібен ID існуючого ресурсу.';
  const quantity = numberValue(body.quantity, 'quantity', 1, limits.quantity, fields);
  const customerCode = textValue(body.customerCode, 'customerCode', 2, 40, fields);
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(customerCode)) fields.customerCode = 'Використайте вигаданий код із латинських літер, цифр, дефісів або підкреслень.';
  fieldsError(fields);
  return { resourceId, quantity, customerCode };
}
async function readJson(req, allowEmpty = false) {
  const length = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(length) && length > limits.bodyBytes) { req.resume(); error(413, 'BODY_TOO_LARGE', 'Body перевищує 32 KiB.'); }
  const chunks = [];
  let size = 0;
  await new Promise((resolve, reject) => {
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limits.bodyBytes) { reject(new ApiError(413, 'BODY_TOO_LARGE', 'Body перевищує 32 KiB.')); return; }
      chunks.push(chunk);
    });
    req.once('end', resolve);
    req.once('error', reject);
    req.once('aborted', () => reject(new ApiError(400, 'ABORTED_BODY', 'Передавання body перервано.')));
  });
  if (!size) {
    if (allowEmpty) return {};
    error(400, 'EMPTY_BODY', 'Потрібен JSON body.');
  }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) error(415, 'JSON_REQUIRED', 'Використайте Content-Type: application/json.');
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { error(400, 'INVALID_JSON', 'Некоректний JSON.'); }
  assertObject(body);
  return body;
}
function writeJson(res, status, body, headers = {}) {
  if (res.destroyed || res.writableEnded) return;
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(text);
}
function applyCors(req, res) {
  let host;
  try { host = new URL('http://' + req.headers.host); }
  catch { error(403, 'LOCAL_HOST_REQUIRED', 'Дозволений лише локальний Host.'); }
  if (!['localhost', '127.0.0.1'].includes(host.hostname) || host.username || host.password) error(403, 'LOCAL_HOST_REQUIRED', 'Дозволений лише localhost або 127.0.0.1.');
  const origin = req.headers.origin;
  if (origin) {
    let parsed;
    try { parsed = new URL(origin); } catch { error(403, 'ORIGIN_NOT_ALLOWED', 'Origin не дозволений.'); }
    if (parsed.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.origin !== origin) error(403, 'ORIGIN_NOT_ALLOWED', 'Дозволені лише локальні HTTP origins.');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Demo-Role, Idempotency-Key');
    res.setHeader('Access-Control-Expose-Headers', 'Idempotency-Replayed');
  }
}

export function createApiServer({ variant = 1 } = {}) {
  const descriptor = variants.find(row => row.variant === variant);
  if (!descriptor) throw new Error('variant має бути цілим числом від 1 до 20.');
  let state = createState(descriptor);
  const server = createServer(async (req, res) => {
    try {
      applyCors(req, res);
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      let url, path;
      try { url = new URL(req.url, 'http://127.0.0.1'); path = decodeURIComponent(url.pathname); }
      catch { error(400, 'INVALID_URL', 'Некоректна адреса запиту.'); }
      if (req.method === 'GET') {
        const delay = queryInteger(url, 'delayMs', 0, limits.delayMs, 0);
        const fail = url.searchParams.get('fail');
        if (fail !== null && fail !== '500') error(400, 'INVALID_QUERY', 'Підтримується тільки fail=500.');
        const payload = copy(readEndpoint(state, descriptor, path, url));
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (fail) error(500, 'DEMO_FAILURE', 'Запитаний демонстраційний збій GET; стан не змінено.');
        writeJson(res, 200, payload); return;
      }
      knownQuery(url, []); // fault injection ніколи не виконується після мутації.
      const resourcePath = path.match(/^\/api\/resources\/([^/]+)$/);
      const cancelPath = path.match(/^\/api\/requests\/([^/]+)\/cancel$/);
      if (req.method === 'POST' && path === '/api/resources') {
        requireEditor(req);
        const body = await readJson(req);
        if (state.resources.length >= limits.resources) error(409, 'DEMO_LIMIT', 'Досягнуто навчальний ліміт ресурсів.');
        const values = validateResource(body, state, descriptor);
        const resource = { id: 'res-' + pad(state.nextResource++), ...values, version: 1 };
        state.resources.push(resource);
        writeJson(res, 201, resource, { Location: '/api/resources/' + resource.id }); return;
      }
      if (req.method === 'PATCH' && resourcePath) {
        requireEditor(req);
        const body = await readJson(req);
        const previous = lookup(state, 'resources', resourcePath[1], resourceIdPattern);
        const fields = {};
        numberValue(body.expectedVersion, 'expectedVersion', 1, Number.MAX_SAFE_INTEGER, fields); fieldsError(fields);
        if (body.expectedVersion !== previous.version) error(409, 'VERSION_CONFLICT', 'Ресурс уже змінено. Перечитайте його перед збереженням.', { expectedVersion: 'Поточна версія: ' + previous.version + '.' });
        const values = validateResource(body, state, descriptor, previous);
        const updated = { id: previous.id, ...values, version: previous.version + 1 };
        state.resources[state.resources.indexOf(previous)] = updated;
        writeJson(res, 200, updated); return;
      }
      if (req.method === 'DELETE' && resourcePath) {
        requireEditor(req);
        knownBody(await readJson(req, true), []);
        const resource = lookup(state, 'resources', resourcePath[1], resourceIdPattern);
        if (activeReserved(state, resource.id)) error(409, 'ACTIVE_REQUESTS', 'Спочатку скасуйте активні заявки цього ресурсу.');
        if (resource.isActive) { resource.isActive = false; resource.version++; }
        writeJson(res, 200, resource); return;
      }
      if (req.method === 'POST' && path === '/api/requests') {
        const body = await readJson(req);
        const values = validateRequest(body, state);
        const key = req.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,79}$/.test(key)) error(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Передайте Idempotency-Key довжиною 8..80 ASCII-символів, наприклад UUID.');
        const fingerprint = JSON.stringify(values);
        const saved = state.keys.get(key);
        if (saved) {
          if (saved.fingerprint !== fingerprint) error(409, 'IDEMPOTENCY_CONFLICT', 'Цей ключ уже використано з іншим payload.');
          writeJson(res, 200, lookup(state, 'requests', saved.id, requestIdPattern), { 'Idempotency-Replayed': 'true' }); return;
        }
        if (state.requests.length >= limits.requests) error(409, 'DEMO_LIMIT', 'Досягнуто навчальний ліміт заявок.');
        const resource = lookup(state, 'resources', values.resourceId, resourceIdPattern);
        if (!resource.isActive) error(409, 'RESOURCE_ARCHIVED', 'Архівований ресурс не можна резервувати.');
        if (resource.available < values.quantity) error(409, 'INSUFFICIENT_AVAILABILITY', 'Недостатньо вільних одиниць.', { quantity: 'Зараз доступно: ' + resource.available + '.' });
        // Від перевірки до зміни стану немає await: у цьому одному процесі резерв атомарний.
        const request = { id: 'req-' + pad(state.nextRequest++, 6), ...values, status: 'Active', unitPriceMinor: resource.priceMinor, totalMinor: resource.priceMinor * values.quantity, createdAt: new Date().toISOString() };
        resource.available -= values.quantity; resource.version++;
        state.requests.push(request);
        state.keys.set(key, { fingerprint, id: request.id });
        writeJson(res, 201, request, { Location: '/api/requests/' + request.id, 'Idempotency-Replayed': 'false' }); return;
      }
      if (req.method === 'POST' && cancelPath) {
        knownBody(await readJson(req, true), []);
        const request = lookup(state, 'requests', cancelPath[1], requestIdPattern);
        if (request.status === 'Active') {
          const resource = lookup(state, 'resources', request.resourceId, resourceIdPattern);
          request.status = 'Cancelled'; resource.available += request.quantity; resource.version++;
        }
        writeJson(res, 200, request); return;
      }
      if (req.method === 'POST' && path === '/api/_demo/reset') {
        requireEditor(req);
        knownBody(await readJson(req, true), []);
        state = createState(descriptor);
        writeJson(res, 200, { reset: true, variant: descriptor.variant, categories: 3, resources: 24, requests: 8 }); return;
      }
      const knownPath = ['/api/meta', '/api/categories', '/api/resources', '/api/requests', '/api/summary', '/api/_demo/reset'].includes(path) || resourcePath || cancelPath || /^\/api\/requests\/[^/]+$/.test(path);
      error(knownPath ? 405 : 404, knownPath ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND', knownPath ? 'HTTP-метод для цього маршруту не підтримується.' : 'Маршрут не знайдено.');
    } catch (err) {
      if (!(err instanceof ApiError)) console.error('Помилка навчального API:', err);
      const details = { code: err instanceof ApiError ? err.code : 'INTERNAL_ERROR', message: err instanceof ApiError ? err.message : 'Внутрішня помилка навчального API.' };
      if (err instanceof ApiError && err.fields) details.fields = err.fields;
      writeJson(res, err instanceof ApiError ? err.status : 500, { error: details });
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 1000;
  server.maxHeadersCount = 100;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let variant = 1, port = 4000;
    const args = process.argv.slice(2);
    if (args.includes('--help')) {
      console.log('node server.mjs --variant 1..20 --port 4000');
    } else {
      for (let index = 0; index < args.length; index += 2) {
        const name = args[index], value = args[index + 1];
        if (!['--variant', '--port'].includes(name) || !/^[1-9]\d*$/.test(value ?? '')) throw new Error('Використайте --variant 1..20 і --port 1..65535.');
        if (name === '--variant') variant = Number(value); else port = Number(value);
      }
      if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('port має бути від 1 до 65535.');
      const server = createApiServer({ variant });
      server.on('error', err => { console.error('Не вдалося запустити API:', err.message); process.exitCode = 1; });
      server.listen(port, '127.0.0.1', () => {
        console.log('Варіант ' + variant + ': ' + variants.find(row => row.variant === variant).title);
        console.log('Навчальний API: http://127.0.0.1:' + port + '/api/meta');
        console.log('Стан у пам’яті; лише вигадані дані. Ctrl+C завершує сервер.');
      });
      const stop = () => { server.close(() => { process.exitCode = 0; }); server.closeAllConnections(); };
      process.once('SIGINT', stop); process.once('SIGTERM', stop);
    }
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
