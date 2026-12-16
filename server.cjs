const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');

const html = fs.readFileSync(
  path.join(__dirname, 'app', 'index.html'),
  'utf8'
);

//хранилище пользователей
const users = new Map();
const sessions = new Map();
const sessionLifetimeMs = 15 * 60 * 1000;
const fallbackSalt = randomBytes(16);

const apiMethods = new Map([
  ['/api/register', 'POST'],
  ['/api/login', 'POST'],
  ['/api/me', 'GET']
]);

function publicUser(user) { //определяет, какие данные можно вернуть в ответе клиенту
  return { id: user.id, email: user.email };
}

const emailPattern =
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

const server = http.createServer(async (req, res) => {
  function send(status, data) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8'
    });
    res.end(JSON.stringify(data));
  }

  if (req.method === 'GET' && req.url === '/background.jpg') {
    try {
      const image = fs.readFileSync(
        path.join(__dirname, 'app', 'background.jpg')
      );

      res.writeHead(200, {
        'Content-Type': 'image/jpeg'
      });

      return res.end(image);
    } catch {
      return send(404, { error: 'Фон не найден' });
    }
  }

  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8'
    });

    return res.end(html);
  }


  const allowedMethod = apiMethods.get(req.url);
  if (!allowedMethod) {
    return send(404, { error: 'Страница не найдена' });
  }
  if (req.method !== allowedMethod) {
    res.setHeader('Allow', allowedMethod);
    return send(405, { error: 'Метод не поддерживается' });
  }

  if (req.url === '/api/me') {
    const authorization = req.headers.authorization || '';
    const token = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorization)?.[1];
    const session = sessions.get(token);

    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(token);
      res.setHeader('WWW-Authenticate', 'Bearer');
      return send(401, { error: 'Требуется действительный токен' });
    }

    res.setHeader('Cache-Control', 'no-store');
    return send(200, { user: publicUser(session.user) });
  }

  try {
    let body = '';

    for await (const chunk of req) {
      body += chunk;

      if (Buffer.byteLength(body) > 16384) {
        return send(413, { error: 'Слишком большой запрос' });
      }
    }

    let data;

    try {
      data = JSON.parse(body) || {};
    } catch {
      return send(400, { error: 'Некорректный JSON' });
    }

    const email = typeof data.email === 'string'
      ? data.email.trim().toLowerCase()
      : '';

    const password = typeof data.password === 'string'
      ? data.password
      : '';

    if (req.url === '/api/login') {
      if (!email || !password) {
        return send(400, { error: 'Введите email и пароль' });
      }

      const user = users.get(email);
      const hash = scryptSync(password, user?.salt ?? fallbackSalt, 32);

      if (!user || !timingSafeEqual(hash, user.hash)) {
        return send(401, { error: 'Неверный email или пароль' });
      }

      const token = randomBytes(32).toString('base64url');
      sessions.set(token, { user, expiresAt: Date.now() + sessionLifetimeMs });
      res.setHeader('Cache-Control', 'no-store');
      return send(200, { token, tokenType: 'Bearer', user: publicUser(user) });
    }  

    if (!email) {
      return send(400, { error: 'Введите email' });
    }

    if (!emailPattern.test(email)) {
      return send(400, { error: 'Введите корректный email' });
    }

    if (password.length < 12 || password.length > 64) {
      return send(400, {
        error: 'Пароль должен содержать от 12 до 64 символов'
      });
    }

    const strongPassword = [
      /[a-z]/,
      /[A-Z]/,
      /\d/,
      /[!@#$%^&*]/
    ].every(pattern => pattern.test(password));

    if (!strongPassword) {
      return send(400, {
        error: 'Добавьте строчную и заглавную буквы, цифру и спецсимвол'
      });
    }

    if (data.confirmPassword !== password) {
      return send(400, { error: 'Пароли не совпадают' });
    }

    if (data.consent !== true) {
      return send(400, {
        error: 'Необходимо принять условия регистрации'
      });
    }

    if (users.has(email)) {
      return send(409, {
        error: 'Пользователь с таким email уже существует'
      });
    }

    const salt = randomBytes(16);
    const user = {
      id: randomUUID(),
      email,
      salt,
      hash: scryptSync(password, salt, 32)
    };

    users.set(email, user);
    return send(201, {
      message: 'Регистрация успешно завершена',
      user: publicUser(user)
    });
    
  } catch {
    return send(500, { error: 'Внутренняя ошибка сервера' });
  }
});

server.listen(3000, '127.0.0.1', () => {
  console.log('Учебный стенд: http://127.0.0.1:3000');
});