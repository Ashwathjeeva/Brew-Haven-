const CART_KEY = 'single-cafe-cart';

const state = {
  items: [],
  orders: [],
  cart: loadCart(),
  selectedCategory: 'All',
  searchTerm: '',
  editingItemId: null,
  focusedItemId: null,
};

const els = {};

const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

function moneyText(value) {
  return money.format(Number(value) || 0);
}

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
}

function getItemById(id) {
  return state.items.find((item) => item.id === Number(id));
}

function cartEntries() {
  return Object.entries(state.cart)
    .map(([id, quantity]) => {
      const item = getItemById(Number(id));
      return item ? { item, quantity } : null;
    })
    .filter(Boolean);
}

function calculateCartTotal() {
  return cartEntries().reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0);
}

function setCartItem(id, quantity) {
  if (quantity <= 0) {
    delete state.cart[id];
  } else {
    state.cart[id] = quantity;
  }
  saveCart();
  renderCart();
}

function addToCart(id, amount = 1) {
  const key = String(id);
  const current = Number(state.cart[key] || 0);
  setCartItem(key, current + amount);
}

function updateUrlForItem(id) {
  const url = new URL(window.location.href);
  url.pathname = `/item/${id}`;
  window.history.pushState({ itemId: id }, '', url);
}

function clearItemUrl() {
  const url = new URL(window.location.href);
  url.pathname = '/';
  url.hash = '';
  window.history.pushState({}, '', url);
}

function attachRefs() {
  const ids = [
    'categoryFilters',
    'menuSearch',
    'menuGrid',
    'cartList',
    'cartTotal',
    'cartCount',
    'placeOrderBtn',
    'customerOrders',
    'metricsStrip',
    'itemForm',
    'editingItemId',
    'itemName',
    'itemPrice',
    'itemCategory',
    'itemImage',
    'itemDescription',
    'itemIngredients',
    'itemAvailable',
    'clearFormBtn',
    'adminItems',
    'adminOrders',
    'itemFocus',
    'resetDemoBtn',
  ];

  for (const id of ids) {
    els[id] = document.getElementById(id);
  }
}

function getApi(pathname, options = {}) {
  return fetch(pathname, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  }).then(async (res) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed: ${res.status}`);
    }
    return data;
  });
}

async function loadData() {
  const data = await getApi('/api/bootstrap');
  state.items = data.items;
  state.orders = data.orders;
  if (!state.focusedItemId) {
    syncRouteToState();
  }
  renderAll();
}

function syncRouteToState() {
  const match = window.location.pathname.match(/^\/item\/(\d+)/);
  state.focusedItemId = match ? Number(match[1]) : null;
}

function renderFilters() {
  const categories = ['All', ...new Set(state.items.map((item) => item.category))];
  els.categoryFilters.innerHTML = '';

  for (const category of categories) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `filter-chip ${state.selectedCategory === category ? 'active' : ''}`;
    button.textContent = category;
    button.addEventListener('click', () => {
      state.selectedCategory = category;
      renderFilters();
      renderMenu();
    });
    els.categoryFilters.appendChild(button);
  }
}

function placeholderImage(label) {
  const encoded = encodeURIComponent(label || 'Cafe item');
  return `https://via.placeholder.com/800x600/f3e6d8/a85a2a?text=${encoded}`;
}

function renderMenu() {
  const term = state.searchTerm.trim().toLowerCase();
  const items = state.items.filter((item) => {
    const matchesCategory = state.selectedCategory === 'All' || item.category === state.selectedCategory;
    const matchesSearch =
      !term ||
      [item.name, item.category, item.description, item.ingredients]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    return matchesCategory && matchesSearch;
  });

  els.menuGrid.innerHTML = '';

  for (const item of items) {
    const card = document.getElementById('menuCardTemplate').content.firstElementChild.cloneNode(true);
    card.querySelector('.menu-image').src = item.image || placeholderImage(item.name);
    card.querySelector('.menu-image').alt = item.name;
    card.querySelector('.menu-category').textContent = item.category;
    card.querySelector('.menu-name').textContent = item.name;
    card.querySelector('.menu-price').textContent = moneyText(item.price);
    card.querySelector('.menu-description').textContent = item.description || 'No description added.';
    card.querySelector('.view-item-btn').addEventListener('click', () => {
      openItem(item.id);
    });
    const addBtn = card.querySelector('.add-item-btn');
    addBtn.disabled = !item.available;
    addBtn.textContent = item.available ? 'Add to cart' : 'Unavailable';
    addBtn.addEventListener('click', () => addToCart(item.id));
    els.menuGrid.appendChild(card);
  }

  if (!items.length) {
    els.menuGrid.innerHTML = '<p class="helper-text">No menu items match this filter.</p>';
  }
}

function renderCart() {
  const entries = cartEntries();
  els.cartList.innerHTML = '';
  els.cartCount.textContent = `${entries.reduce((sum, entry) => sum + entry.quantity, 0)} items`;
  els.cartTotal.textContent = moneyText(calculateCartTotal());

  for (const entry of entries) {
    const row = document.getElementById('cartRowTemplate').content.firstElementChild.cloneNode(true);
    row.querySelector('.cart-name').textContent = entry.item.name;
    row.querySelector('.cart-meta').textContent = `${moneyText(entry.item.price)} each`;
    row.querySelector('.cart-qty').textContent = entry.quantity;
    row.querySelector('.minus-btn').addEventListener('click', () => {
      addToCart(entry.item.id, -1);
      renderAll();
    });
    row.querySelector('.plus-btn').addEventListener('click', () => {
      addToCart(entry.item.id, 1);
      renderAll();
    });
    els.cartList.appendChild(row);
  }

  if (!entries.length) {
    els.cartList.innerHTML = '<p class="helper-text">Your cart is empty. Add a coffee or snack to start.</p>';
  }
}

function renderCustomerOrders() {
  const latest = state.orders.slice(0, 4);
  els.customerOrders.innerHTML = '';

  for (const order of latest) {
    const card = document.getElementById('orderCardTemplate').content.firstElementChild.cloneNode(true);
    card.querySelector('.order-id').textContent = `Order #${order.id}`;
    card.querySelector('.order-title').textContent = order.status;
    const pill = card.querySelector('.status-pill');
    pill.dataset.status = order.status;
    pill.textContent = order.status;
    card.querySelector('.order-items').textContent = order.items
      .map((entry) => `${entry.name} x${entry.quantity}`)
      .join(', ');
    card.querySelector('.order-total').textContent = moneyText(order.totalPrice);
    els.customerOrders.appendChild(card);
  }

  if (!latest.length) {
    els.customerOrders.innerHTML = '<p class="helper-text">No orders yet.</p>';
  }
}

function renderMetrics() {
  const activeOrders = state.orders.filter((order) => ['Placed', 'Preparing', 'Ready'].includes(order.status)).length;
  const availableItems = state.items.filter((item) => item.available).length;
  const totalRevenue = state.orders
    .filter((order) => order.status !== 'Rejected')
    .reduce((sum, order) => sum + order.totalPrice, 0);

  els.metricsStrip.innerHTML = '';
  const metrics = [
    { label: 'Menu items', value: state.items.length },
    { label: 'Available', value: availableItems },
    { label: 'Active orders', value: activeOrders },
    { label: 'Revenue', value: moneyText(totalRevenue) },
  ];

  for (const metric of metrics) {
    const box = document.createElement('div');
    box.className = 'metric';
    box.innerHTML = `<strong>${metric.value}</strong><span>${metric.label}</span>`;
    els.metricsStrip.appendChild(box);
  }
}

function orderActionButtons(order) {
  const actions = [];
  if (order.status === 'Placed') {
    actions.push(['Accept', 'Preparing']);
    actions.push(['Reject', 'Rejected']);
  } else if (order.status === 'Preparing') {
    actions.push(['Ready', 'Ready']);
    actions.push(['Complete', 'Completed']);
    actions.push(['Reject', 'Rejected']);
  } else if (order.status === 'Ready') {
    actions.push(['Complete', 'Completed']);
  }
  return actions;
}

function renderAdminOrders() {
  els.adminOrders.innerHTML = '';

  for (const order of state.orders) {
    const card = document.getElementById('orderCardTemplate').content.firstElementChild.cloneNode(true);
    card.querySelector('.order-id').textContent = `Order #${order.id}`;
    card.querySelector('.order-title').textContent = new Date(order.createdAt).toLocaleString();
    const pill = card.querySelector('.status-pill');
    pill.dataset.status = order.status;
    pill.textContent = order.status;
    card.querySelector('.order-items').textContent = order.items
      .map((entry) => `${entry.name} x${entry.quantity}`)
      .join(', ');
    card.querySelector('.order-total').textContent = moneyText(order.totalPrice);

    const actions = document.createElement('div');
    actions.className = 'inline-actions';
    for (const [label, status] of orderActionButtons(order)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary-btn';
      button.textContent = label;
      button.addEventListener('click', () => updateOrderStatus(order.id, status));
      actions.appendChild(button);
    }
    if (actions.children.length) {
      card.appendChild(actions);
    }

    els.adminOrders.appendChild(card);
  }

  if (!state.orders.length) {
    els.adminOrders.innerHTML = '<p class="helper-text">No orders yet.</p>';
  }
}

function renderAdminItems() {
  els.adminItems.innerHTML = '';

  for (const item of state.items) {
    const card = document.getElementById('adminItemTemplate').content.firstElementChild.cloneNode(true);
    card.querySelector('.admin-item-image').src = item.image || placeholderImage(item.name);
    card.querySelector('.admin-item-image').alt = item.name;
    card.querySelector('.menu-category').textContent = item.category;
    card.querySelector('.menu-name').textContent = item.name;
    card.querySelector('.menu-price').textContent = moneyText(item.price);
    card.querySelector('.menu-description').textContent = item.description || 'No description added.';
    card.querySelector('.ingredient-line').textContent = item.ingredients
      ? `Ingredients: ${item.ingredients}`
      : 'Ingredients not listed.';
    card.querySelector('.availability-line').textContent = item.available ? 'Available now' : 'Marked unavailable';

    card.querySelector('.edit-item-btn').addEventListener('click', () => fillForm(item));
    card.querySelector('.delete-item-btn').addEventListener('click', () => deleteItem(item.id));

    const canvas = card.querySelector('.qr-canvas');
    const link = `${window.location.origin}/item/${item.id}`;
    card.querySelector('.qr-link').textContent = link;

    if (window.QRCode && typeof window.QRCode.toCanvas === 'function') {
      window.QRCode.toCanvas(canvas, link, { width: 160, margin: 1 }, (error) => {
        if (error) {
          console.error(error);
        }
      });
    } else {
      const context = canvas.getContext('2d');
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#a85a2a';
      context.font = 'bold 18px sans-serif';
      context.fillText('QR unavailable', 18, 86);
    }

    card.querySelector('.copy-link-btn').addEventListener('click', async () => {
      await navigator.clipboard.writeText(link);
    });
    card.querySelector('.download-qr-btn').addEventListener('click', () => downloadCanvas(canvas, `${item.name}-qr.png`));

    els.adminItems.appendChild(card);
  }
}

function renderItemFocus() {
  const item = state.focusedItemId ? getItemById(state.focusedItemId) : null;
  if (!item) {
    els.itemFocus.innerHTML = '';
    return;
  }

  const card = document.createElement('article');
  card.className = 'item-focus-card';
  card.innerHTML = `
    <div class="panel-card-heading">
      <div>
        <p class="eyebrow">QR item page</p>
        <h3>${item.name}</h3>
      </div>
      <div class="inline-actions">
        <button class="secondary-btn" type="button" id="viewMenuBtn">View full menu</button>
        <button class="primary-btn" type="button" id="focusAddBtn">${item.available ? 'Add to cart' : 'Unavailable'}</button>
      </div>
    </div>
    <div class="item-focus-grid">
      <img class="item-focus-image" alt="${item.name}" src="${item.image || placeholderImage(item.name)}" />
      <div class="item-focus-copy">
        <p class="menu-category">${item.category}</p>
        <p class="menu-description">${item.description || 'No description added.'}</p>
        <p class="ingredient-line">${item.ingredients ? `Ingredients: ${item.ingredients}` : 'Ingredients not listed.'}</p>
        <p class="helper-text">${item.available ? 'Ready to order from the QR page.' : 'This item is currently unavailable.'}</p>
        <strong class="menu-price">${moneyText(item.price)}</strong>
      </div>
    </div>
  `;

  els.itemFocus.innerHTML = '';
  els.itemFocus.appendChild(card);
  card.querySelector('#viewMenuBtn').addEventListener('click', () => {
    clearItemUrl();
    state.focusedItemId = null;
    document.getElementById('menu-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  card.querySelector('#focusAddBtn').disabled = !item.available;
  card.querySelector('#focusAddBtn').addEventListener('click', () => {
    addToCart(item.id);
    renderAll();
  });
}

function downloadCanvas(canvas, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function fillForm(item) {
  state.editingItemId = item.id;
  els.editingItemId.value = item.id;
  els.itemName.value = item.name;
  els.itemPrice.value = item.price;
  els.itemCategory.value = item.category;
  els.itemImage.value = item.image;
  els.itemDescription.value = item.description;
  els.itemIngredients.value = item.ingredients;
  els.itemAvailable.checked = Boolean(item.available);
  els.itemForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearForm() {
  state.editingItemId = null;
  els.editingItemId.value = '';
  els.itemForm.reset();
  els.itemAvailable.checked = true;
}

async function saveItem(event) {
  event.preventDefault();
  const payload = {
    name: els.itemName.value.trim(),
    price: Number(els.itemPrice.value),
    category: els.itemCategory.value.trim(),
    image: els.itemImage.value.trim(),
    description: els.itemDescription.value.trim(),
    ingredients: els.itemIngredients.value.trim(),
    available: els.itemAvailable.checked,
  };

  const url = state.editingItemId ? `/api/items/${state.editingItemId}` : '/api/items';
  const method = state.editingItemId ? 'PUT' : 'POST';
  await getApi(url, {
    method,
    body: JSON.stringify(payload),
  });
  clearForm();
  await loadData();
}

async function deleteItem(id) {
  if (!window.confirm('Delete this item?')) {
    return;
  }
  await getApi(`/api/items/${id}`, { method: 'DELETE' });
  if (state.focusedItemId === id) {
    state.focusedItemId = null;
    clearItemUrl();
  }
  await loadData();
}

async function updateOrderStatus(id, status) {
  await getApi(`/api/orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  await loadData();
}

async function placeOrder() {
  const entries = cartEntries();
  if (!entries.length) {
    alert('Your cart is empty.');
    return;
  }

  await getApi('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      items: entries.map((entry) => ({
        itemId: entry.item.id,
        quantity: entry.quantity,
      })),
    }),
  });

  state.cart = {};
  saveCart();
  renderAll();
}

function openItem(id) {
  state.focusedItemId = Number(id);
  updateUrlForItem(id);
  renderItemFocus();
  els.itemFocus.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function bindEvents() {
  els.menuSearch.addEventListener('input', (event) => {
    state.searchTerm = event.target.value;
    renderMenu();
  });

  els.placeOrderBtn.addEventListener('click', placeOrder);
  els.itemForm.addEventListener('submit', saveItem);
  els.clearFormBtn.addEventListener('click', clearForm);
  els.resetDemoBtn.addEventListener('click', async () => {
    await getApi('/api/reset', { method: 'POST' });
    localStorage.removeItem(CART_KEY);
    state.cart = {};
    await loadData();
  });
  window.addEventListener('popstate', () => {
    syncRouteToState();
    renderItemFocus();
  });
}

function renderAll() {
  renderFilters();
  renderMenu();
  renderCart();
  renderCustomerOrders();
  renderMetrics();
  renderAdminOrders();
  renderAdminItems();
  renderItemFocus();
}

function startRealtimeUpdates() {
  const source = new EventSource('/api/events');
  source.onmessage = (event) => {
    const data = JSON.parse(event.data);
    state.items = data.items;
    state.orders = data.orders;
    if (state.focusedItemId && !getItemById(state.focusedItemId)) {
      state.focusedItemId = null;
      clearItemUrl();
    }
    renderAll();
  };
}

document.addEventListener('DOMContentLoaded', async () => {
  attachRefs();
  bindEvents();
  syncRouteToState();
  startRealtimeUpdates();
  try {
    await loadData();
  } catch (error) {
    console.error(error);
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<div style="padding:16px;background:#fee;border:1px solid #f99;">Backend not reachable. Run <code>npm start</code> and refresh.</div>',
    );
  }
});