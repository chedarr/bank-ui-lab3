const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

const validPassword = 'BankTest2026!';

function registrationData(password = validPassword) {
  return {
    email: `api-${randomUUID()}@example.test`,
    password,
    confirmPassword: password,
    consent: true
  };
}

function bearer(token) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

async function registerAccount(request) {
  const data = registrationData();
  const response = await request.post('/api/register', { data });
  expect(response.status()).toBe(201);
  return data;
}

async function login(request, email) {
  const response = await request.post('/api/login', {
    data: { email, password: validPassword }
  });
  expect(response.status()).toBe(200);
  return response.json();
}

test('API-01 Успешная регистрация', async ({ request }) => {
  const data = registrationData();
  const response = await request.post('/api/register', { data });

  expect(response.status()).toBe(201);
  expect(await response.json()).toEqual({
    message: 'Регистрация успешно завершена',
    user: { id: expect.any(String), email: data.email }
  });
});

test('API-02 Невалидный email', async ({ request }) => {
  const data = { ...registrationData(), email: 'invalid.example.test' };
  const response = await request.post('/api/register', { data });

  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ error: 'Введите корректный email' });
});

test('API-03 Дубликат email', async ({ request }) => {
  const data = await registerAccount(request);
  const response = await request.post('/api/register', { data });

  expect(response.status()).toBe(409);
  expect(await response.json()).toEqual({
    error: 'Пользователь с таким email уже существует'
  });
});

test('API-04 Успешный логин', async ({ request }) => {
  const { email } = await registerAccount(request);
  const body = await login(request, email);

  expect(body.token).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(body.tokenType).toBe('Bearer');
  expect(body.user).toEqual({ id: expect.any(String), email });
});

test('API-05 Неверный пароль', async ({ request }) => {
  const { email } = await registerAccount(request);
  const response = await request.post('/api/login', {
    data: { email, password: 'WrongPassword2026!' }
  });

  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: 'Неверный email или пароль' });
});

test('API-06 Профиль без токена', async ({ request }) => {
  const response = await request.get('/api/me');

  expect(response.status()).toBe(401);
  expect(response.headers()['www-authenticate']).toBe('Bearer');
});

test('API-07 Профиль с неверным токеном', async ({ request }) => {
  const response = await request.get('/api/me', bearer('invalid-test-token'));

  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: 'Требуется действительный токен' });
});

test('API-08 Пароль из 11 символов', async ({ request }) => {
  const data = registrationData('Aa1!xxxxxxx');
  const response = await request.post('/api/register', { data });

  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({
    error: 'Пароль должен содержать от 12 до 64 символов'
  });
});

test('API-09 Пароль из 12 символов', async ({ request }) => {
  const data = registrationData('Aa1!xxxxxxxx');
  const response = await request.post('/api/register', { data });

  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ user: { email: data.email } });
});

test('API-10 Структура профиля', async ({ request }) => {
  const { email } = await registerAccount(request);
  const { token, user } = await login(request, email);
  const response = await request.get('/api/me', bearer(token));

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/json');
  expect(await response.json()).toEqual({ user: { id: user.id, email } });
});

test('API-11 Неподдерживаемый метод', async ({ request }) => {
  const response = await request.get('/api/register');

  expect(response.status()).toBe(405);
  expect(response.headers().allow).toBe('POST');
  expect(await response.json()).toEqual({ error: 'Метод не поддерживается' });
});