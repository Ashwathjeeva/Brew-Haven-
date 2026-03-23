const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_FILE = path.join(ROOT, 'data.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const SAMPLE_DATA = {
  nextItemId: 104,
  nextOrderId: 5001,
  items: [
    {
      id: 101,
      name: 'Cappuccino',
      price: 120,
      category: 'Coffee',
      image:
        'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=1200&q=80',
      description: 'Classic espresso with steamed milk and a rich foam cap.',
      ingredients: 'espresso, steamed milk, milk foam',
      available: true,
    },
    {
      id: 102,
      name: 'Veg Puff',
      price: 45,
      category: 'Snacks',
      image:
        'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1200&q=80',
      description: 'Flaky pastry with a lightly spiced vegetable filling.',
      ingredients: 'puff pastry, potato, peas, spices',
      available: true,
    },
    {
      id: 103,
      name: 'Cafe Combo',
      price: 180,
      category: 'Combos',
      image:
        'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=80',
      description: 'Coffee plus a snack at a bundled price.',
      ingredients: 'coffee, snack of the day',
      available: true,
    },
  ],
  orders: [
    {
      id: 5000,
      totalPrice: 240,
      status: 'Preparing',
      createdAt: new Date().toISOString(),
      items: [
        {
          itemId: 101,
          name: 'Cappuccino',
          price: 120,
          quantity: 2,
        },
      ],
    },
  ],
};

function readJSON(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.error(`Failed to read ${filePath}:`, error);
    return fallback;
  }
}

function writeJSON(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function loadStore() {
  const store = readJSON(DATA_FILE, SAMPLE_DATA);
  if (!store.items || !store.orders) {
    return structuredClone(SAMPLE_DATA);
  }
  return store;
}

const store = loadStore();
if (!fs.existsSync(DATA_FILE)) {
  writeJSON(DATA_FILE, store);
}

const clients = new Set();

function persist() {
  writeJSON(DATA_FILE, store);
  broadcast();
}

function resetStore() {
  store.nextItemId = SAMPLE_DATA.nextItemId;
  store.nextOrderId = SAMPLE_DATA.nextOrderId;
  store.items = structuredClone(SAMPLE_DATA.items);
  store.orders = structuredClone(SAMPLE_DATA.orders);
  persist();
}

function broadcast() {
  const payload = `data: ${JSON.stringify({
    type: 'sync',
    items: store.items,
    orders: store.orders,
  })}\n\n`;

  for (const client of clients) {
    client.write(payload);
  }
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function nextId(key) {
  const current = Number(store[key]) || 1;
  store[key] = current + 1;
  return current;
}

function getItemById(id) {
  return store.items.find((item) => item.id === id);
}

function normalizeOrderItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Order must include at least one item.');
  }

  return rawItems.map((entry) => {
    const itemId = Number(entry.itemId);
    const quantity = Number(entry.quantity);
    const item = getItemById(itemId);

    if (!item) {
      throw new Error(`Item ${itemId} was not found.`);
    }

    if (!item.available) {
      throw new Error(`${item.name} is currently unavailable.`);
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error(`Invalid quantity for item ${itemId}.`);
    }

    return {
      itemId: item.id,
      name: item.name,
      price: Number(item.price),
      quantity,
    };
  });
}

function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function sendStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(filePath);

  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  res.end(content);
}

function serveAppShell(res) {
  sendStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
}

function handleItemRoute(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  return parts[0] === 'item' && Boolean(parts[1]);
}

async function handleApi(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/bootstrap') {
    sendJson(res, 200, {
      items: store.items,
      orders: store.orders,
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/items') {
    sendJson(res, 200, store.items);
    return;
  }

  if (req.method === 'GET' && pathname.startsWith('/api/items/')) {
    const id = Number(pathname.split('/').pop());
    const item = getItemById(id);
    if (!item) {
      sendJson(res, 404, { error: 'Item not found' });
      return;
    }
    sendJson(res, 200, item);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/items') {
    const body = await parseBody(req);
    const item = {
      id: nextId('nextItemId'),
      name: String(body.name || '').trim(),
      price: Number(body.price),
      category: String(body.category || 'Coffee').trim(),
      image: String(body.image || '').trim(),
      description: String(body.description || '').trim(),
      ingredients: String(body.ingredients || '').trim(),
      available: body.available !== false,
    };

    if (!item.name) {
      throw new Error('Item name is required.');
    }
    if (!Number.isFinite(item.price) || item.price < 0) {
      throw new Error('Item price must be a non-negative number.');
    }

    store.items.push(item);
    persist();
    sendJson(res, 201, item);
    return;
  }

  if (req.method === 'PUT' && pathname.startsWith('/api/items/')) {
    const id = Number(pathname.split('/').pop());
    const item = getItemById(id);
    if (!item) {
      sendJson(res, 404, { error: 'Item not found' });
      return;
    }

    const body = await parseBody(req);
    const nextItem = {
      ...item,
      name: body.name !== undefined ? String(body.name).trim() : item.name,
      price: body.price !== undefined ? Number(body.price) : item.price,
      category: body.category !== undefined ? String(body.category).trim() : item.category,
      image: body.image !== undefined ? String(body.image).trim() : item.image,
      description: body.description !== undefined ? String(body.description).trim() : item.description,
      ingredients: body.ingredients !== undefined ? String(body.ingredients).trim() : item.ingredients,
      available: body.available !== undefined ? Boolean(body.available) : item.available,
    };

    if (!nextItem.name) {
      throw new Error('Item name is required.');
    }
    if (!Number.isFinite(nextItem.price) || nextItem.price < 0) {
      throw new Error('Item price must be a non-negative number.');
    }

    Object.assign(item, nextItem);
    persist();
    sendJson(res, 200, item);
    return;
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/items/')) {
    const id = Number(pathname.split('/').pop());
    const index = store.items.findIndex((item) => item.id === id);
    if (index === -1) {
      sendJson(res, 404, { error: 'Item not found' });
      return;
    }

    store.items.splice(index, 1);
    persist();
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/orders') {
    sendJson(res, 200, store.orders.slice().sort((a, b) => b.id - a.id));
    return;
  }

  if (req.method === 'POST' && pathname === '/api/orders') {
    const body = await parseBody(req);
    const items = normalizeOrderItems(body.items);
    const order = {
      id: nextId('nextOrderId'),
      totalPrice: calculateTotal(items),
      status: 'Preparing',
      createdAt: new Date().toISOString(),
      items,
    };

    store.orders.unshift(order);
    persist();
    sendJson(res, 201, order);
    return;
  }

  if (req.method === 'PATCH' && pathname.startsWith('/api/orders/')) {
    const id = Number(pathname.split('/').pop());
    const order = store.orders.find((entry) => entry.id === id);
    if (!order) {
      sendJson(res, 404, { error: 'Order not found' });
      return;
    }

    const body = await parseBody(req);
    const allowedStatuses = new Set(['Placed', 'Preparing', 'Ready', 'Completed', 'Rejected']);
    const nextStatus = String(body.status || '').trim();

    if (!allowedStatuses.has(nextStatus)) {
      throw new Error('Invalid status.');
    }

    order.status = nextStatus;
    persist();
    sendJson(res, 200, order);
    return;
  }

  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, time: new Date().toISOString() });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/reset') {
    resetStore();
    sendJson(res, 200, {
      ok: true,
      items: store.items,
      orders: store.orders,
    });
    return;
  }

  sendJson(res, 404, { error: 'Route not found' });
}

function routeRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;

  if (pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`data: ${JSON.stringify({ type: 'sync', items: store.items, orders: store.orders })}\n\n`);

    clients.add(res);
    req.on('close', () => {
      clients.delete(res);
    });
    return;
  }

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname).catch((error) => {
      console.error(error);
      sendJson(res, 400, { error: error.message || 'Bad request' });
    });
    return;
  }

  if (pathname === '/' || handleItemRoute(pathname)) {
    serveAppShell(res);
    return;
  }

  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    sendStaticFile(res, filePath);
    return;
  }

  serveAppShell(res);
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  try {
    routeRequest(req, res);
  } catch (error) {
    console.error(error);
    sendText(res, 500, 'Internal server error');
  }
});

server.listen(PORT, () => {
  console.log(`Single cafe system running at http://localhost:${PORT}`);
});
