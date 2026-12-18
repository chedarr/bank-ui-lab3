import http from 'k6/http';
import { check } from 'k6';

const baseUrl = 'http://127.0.0.1:3000';
const password = 'Laba5K6!Test';
const profile = __ENV.PROFILE || 'trial';

// В каждой паре указаны длительность и целевое число входов в секунду.
// Запросов к главной странице вдвое больше.
const profiles = {
  trial: [['5s', 1], ['10s', 1], ['5s', 0]],
  load: [['30s', 5], ['4m', 5], ['15s', 0]],
  stress: [
    ['30s', 5], ['30s', 5],
    ['15s', 10], ['45s', 10],
    ['15s', 15], ['45s', 15],
    ['15s', 25], ['45s', 25],
    ['15s', 0]
  ]
};

if (!Array.isArray(profiles[profile])) {
  throw new Error('PROFILE must be trial, load or stress');
}

function scenario(exec, multiplier, preAllocatedVUs) {
  return {
    executor: 'ramping-arrival-rate',
    exec,
    startRate: 0,
    timeUnit: '1s',
    preAllocatedVUs,
    gracefulStop: '5s',
    stages: profiles[profile].map(([duration, rate]) => ({
      duration,
      target: rate * multiplier
    }))
  };
}

const vuPool = { trial: 5, load: 15, stress: 60 }[profile];

export const options = {
  maxRedirects: 0,
  summaryTrendStats: ['avg', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    homepage: scenario('openHome', 2, vuPool * 2),
    login: scenario('logIn', 1, vuPool)
  },
  thresholds: {
    'http_req_duration{scenario:homepage}': ['p(95)<2000'],
    'http_req_duration{scenario:login}': ['p(95)<2000'],
    'http_req_failed{scenario:homepage}': ['rate<0.01'],
    'http_req_failed{scenario:login}': ['rate<0.01'],
    checks: ['rate>0.99'],
    dropped_iterations: ['count==0'],
    ...(profile === 'load' ? { http_reqs: ['rate>=13'] } : {})
  }
};

const jsonParams = {
  headers: { 'Content-Type': 'application/json' },
  timeout: '5s'
};

export function setup() {
  const email = `lab5-k6-${Date.now()}@example.test`;
  const response = http.post(`${baseUrl}/api/register`, JSON.stringify({
    email,
    password,
    confirmPassword: password,
    consent: true
  }), jsonParams);

  if (response.status !== 201) {
    throw new Error(`Setup: registration returned HTTP ${response.status}`);
  }
  return { email };
}

export function openHome() {
  const response = http.get(`${baseUrl}/`, { timeout: '5s' });
  check(response, {
    'home: 200 and registration form': r =>
      r.status === 200 && r.body.includes('Зарегистрироваться')
  });
}

export function logIn({ email }) {
  const response = http.post(`${baseUrl}/api/login`, JSON.stringify({
    email,
    password
  }), jsonParams);

  let body;
  try {
    body = response.json();
  } catch {
    body = null;
  }

  check(response, {
    'login: 200 and token for the expected user': r =>
      r.status === 200 && body?.tokenType === 'Bearer' &&
      typeof body?.token === 'string' && body.token.length > 0 &&
      body?.user?.email === email
  });
}