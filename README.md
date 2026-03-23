# Single Cafe System

This project is a small full-stack cafe ordering app for interview/demo use.

## What it does

- Customers can browse the menu, search and filter items, add them to a cart, and place an order.
- Cafe staff can add, edit, delete items, change availability, and update order status.
- Each item has its own QR page at `/item/:id`.
- Orders update in real time through server-sent events.

## Run it

```bash
npm start
```

Open:

- `http://localhost:3000/` for the main app
- `http://localhost:3000/item/101` for a QR-style item page

## Production structure

- `server.js` runs the backend and serves the frontend from `public/`
- `public/index.html`, `public/styles.css`, and `public/app.js` contain the browser app
- `data.json` stores the demo database
- `Dockerfile` is included for container deployment

## Deploy

If your hosting platform supports Node:

- build command: none
- start command: `npm start`

If it prefers Docker:

- build the provided `Dockerfile`
- expose port `3000`

## Backend design

The backend is a small Node HTTP server with JSON file persistence in `data.json`.

Main data objects:

- `items`
- `orders`
- `nextItemId`
- `nextOrderId`

API routes:

- `GET /api/items`
- `GET /api/items/:id`
- `POST /api/items`
- `PUT /api/items/:id`
- `DELETE /api/items/:id`
- `GET /api/orders`
- `POST /api/orders`
- `PATCH /api/orders/:id`
- `GET /api/events`

## Interview database mapping

If you explain this as SQL tables, the equivalent schema is:

- `users` - optional login for customer/staff/admin
- `menu_items(id, name, price, category, image, description, ingredients, available)`
- `orders(id, total_price, status, created_at)`
- `order_items(order_id, item_id, quantity, price_at_purchase)`

In this demo, those tables are represented in `data.json`.

## Flow

1. Customer opens the site.
2. The menu loads from the backend.
3. Customer adds items to the cart.
4. Customer places the order.
5. The order is stored on the server.
6. Admin/staff updates order status.
7. The customer screen updates in real time.

## QR item pages

Every item has a unique URL:

`/item/101`

That page shows:

- name
- price
- image
- description
- ingredients
- add-to-cart button

The admin panel shows the same URL and can render a QR code for it in the browser.

## Notes

- This project uses client-side `EventSource` for live updates.
- Data persists to `data.json`, so changes remain after server restart.
