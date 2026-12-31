// Fictional interfaces drawn on canvas, so the studio has something real to compare on first load.
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function sheet(width, height, background) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.textBaseline = 'top';
  const box = (x, y, w, h, color, radius = 0) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, radius); g.fill(); };
  const text = (value, x, y, size, color, weight = 400, align = 'left') => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(value, x, y);
  };
  box(0, 0, width, height, background);
  return { canvas, box, text };
}

const ink = '#22252b';
const soft = '#6a7079';

/** The shop's header, with the notice that was added to every page. Content starts at `top`. */
function shop(height, after) {
  const push = after ? 64 : 0;
  const { canvas, box, text } = sheet(880, height + push, '#ffffff');
  box(0, 0, 880, 60, '#22252b');
  text('Cassette & Co.', 40, 19, 18, '#ffffff', 700);
  text('Basket   Delivery   Payment', 840, 21, 14, '#c9ced6', 400, 'right');
  if (after) {
    box(40, 80, 800, 48, '#fdf1d3', 6);
    text('Orders placed after Friday 16:00 ship on Monday.', 60, 95, 14, '#5c4508', 600);
  }
  return { canvas, box, text, top: 88 + push };
}

function checkout(after) {
  const { canvas, box, text, top } = shop(640, after);
  text('Payment', 40, top, 30, ink, 700);
  text('Card details', 40, top + 62, 16, ink, 600);
  [['Card number', 0, 440], ['Expiry date', 80, 210], ['Security code', 80, 210]].forEach(([label, y, w], i) => {
    const x = i === 2 ? 270 : 40;
    text(label, x, top + 96 + y, 13, soft);
    box(x, top + 116 + y, w, 40, '#aeb4bd', 5);
    box(x + 1, top + 117 + y, w - 2, 38, '#ffffff', 4);
  });
  text('Billing address', 40, top + 272, 16, ink, 600);
  text('Same as delivery: 14 Harbour Lane, Bristol', 40, top + 302, 14, soft);
  box(40, top + 356, 440, 50, after ? '#0b6e4f' : '#2456c7', 6);
  text('Pay £212.50', 260, top + 371, 16, '#ffffff', 600, 'center');
  box(540, top + 4, 300, 316, '#f3f4f6', 8);
  text('Your order', 564, top + 28, 16, ink, 600);
  [['11-speed cassette, 11-34T', '£64.00'], ['Chain, 116 links', '£28.50'], ['Hydraulic brake set', '£120.00']].forEach(([item, price], i) => {
    text(item, 564, top + 70 + i * 44, 14, ink);
    text(price, 816, top + 70 + i * 44, 14, ink, 600, 'right');
    box(564, top + 100 + i * 44, 252, 1, '#d9dce1');
  });
  text('Delivery', 564, top + 214, 14, soft);
  text('Free', 816, top + 214, 14, ink, 600, 'right');
  text('Total', 564, top + 266, 18, ink, 700);
  text('£212.50', 816, top + 266, 18, ink, 700, 'right');
  return canvas;
}

function basket(after) {
  const { canvas, box, text, top } = shop(470, after);
  text('Basket', 40, top, 30, ink, 700);
  [['11-speed cassette, 11-34T', '1', '£64.00'], ['Chain, 116 links', '1', '£28.50'], ['Hydraulic brake set', '1', '£120.00']].forEach(([item, count, price], i) => {
    const y = top + 70 + i * 68;
    box(40, y, 800, 1, '#d9dce1');
    box(40, y + 14, 40, 40, '#f3f4f6', 6);
    text(item, 100, y + 25, 15, ink, 600);
    text(`Quantity ${count}`, 520, y + 25, 14, soft);
    text(price, 840, y + 25, 15, ink, 600, 'right');
  });
  box(40, top + 274, 800, 1, '#d9dce1');
  text('Total £212.50', 840, top + 296, 18, ink, 700, 'right');
  return canvas;
}

function delivery(after) {
  const { canvas, box, text, top } = shop(520, after);
  text('Delivery', 40, top, 30, ink, 700);
  [['Standard', 'Two to three working days', 'Free'], ['Next day', 'Order before 14:00', '£6.90'], ['Collect in Bristol', 'Ready in two hours', 'Free']].forEach(([name, detail, price], i) => {
    const y = top + 62 + i * 84;
    box(40, y, 800, 70, i ? '#d9dce1' : '#2456c7', 8);
    box(42, y + 2, 796, 66, '#ffffff', 6);
    box(62, y + 26, 18, 18, i ? '#aeb4bd' : '#2456c7', 9);
    box(66, y + 30, 10, 10, '#ffffff', 5);
    text(name, 100, y + 16, 15, ink, 600);
    text(detail, 100, y + 39, 13, soft);
    text(price, 816, y + 26, 15, ink, 600, 'right');
  });
  box(40, top + 336, 240, 48, '#2456c7', 6);
  text('Continue to payment', 160, top + 351, 15, '#ffffff', 600, 'center');
  return canvas;
}

function orders(after) {
  const { canvas, box, text, top } = shop(420, after);
  text('Your orders', 40, top, 30, ink, 700);
  [['Order 4187', '12 February', 'Delivered'], ['Order 4102', '28 January', 'Delivered'], ['Order 3990', '9 January', 'Returned'], ['Order 3921', '18 December', 'Delivered']].forEach(([name, date, status], i) => {
    const y = top + 66 + i * 54;
    box(40, y, 800, 1, '#d9dce1');
    text(name, 40, y + 18, 15, ink, 600);
    text(date, 300, y + 18, 14, soft);
    text(status, 840, y + 18, 14, status === 'Returned' ? '#8a3b12' : ink, 400, 'right');
  });
  return canvas;
}

function timetable(after) {
  const all = [['06:10', '07:25', 'Skarholm', 'On time'], ['07:40', '08:55', 'Skarholm', 'On time'], ['08:30', '10:20', 'Nordvik via Tarn', 'On time'],
    ['10:05', '11:20', 'Skarholm', 'On time'], ['11:45', '13:35', 'Nordvik via Tarn', 'On time'], ['13:15', '14:30', 'Skarholm', 'On time'],
    ['15:00', '16:50', 'Nordvik via Tarn', 'On time'], ['16:35', '17:50', 'Skarholm', 'On time'], ['18:20', '19:35', 'Skarholm', 'On time']];
  const sailings = after ? all.filter((_, i) => i !== 4).map(row => (row[0] === '16:35' ? ['16:55', '18:10', row[2], 'Delayed'] : row)) : all;
  const { canvas, box, text } = sheet(880, 224 + sailings.length * 48, '#f7f9fb');
  box(0, 0, 880, 112, '#0d3b52');
  text('Departures from Lindhavn', 40, 28, 30, '#ffffff', 700);
  text('Saturday sailings, passenger and vehicle', 40, 70, 15, '#a9cbd9');
  ['Departs', 'Arrives', 'Destination', 'Status'].forEach((label, i) => text(label, [40, 170, 300, 700][i], 134, 13, '#5a6b76', 600));
  sailings.forEach((row, i) => {
    const y = 164 + i * 48;
    box(40, y, 800, 1, '#d5dee4');
    row.forEach((value, c) => text(value, [40, 170, 300, 700][c], y + 14, 16, value === 'Delayed' ? '#b3401f' : '#152a35', c === 0 || value === 'Delayed' ? 700 : 400));
  });
  text('Check in closes 20 minutes before departure.', 40, 184 + sailings.length * 48, 13, '#5a6b76');
  return canvas;
}

function usage(after) {
  const push = after ? 88 : 0;
  const { canvas, box, text } = sheet(880, 600, '#ffffff');
  box(0, 0, 200, 600, '#1d2b26');
  text('Tidepool', 28, 28, 20, '#ffffff', 700);
  ['Projects', 'Deploys', 'Usage', 'Members', 'Settings'].forEach((item, i) => {
    if (item === 'Usage') box(16, 86 + i * 42, 168, 34, '#37504a', 5);
    text(item, 28, 94 + i * 42, 14, item === 'Usage' ? '#ffffff' : '#a7bab3', item === 'Usage' ? 600 : 400);
  });
  text('Usage this month', 240, 32, 26, '#18211e', 700);
  text('Resets on 1 March', 240, 70, 14, '#66736e');
  if (after) {
    box(240, 108, 600, 68, '#fbe9e4', 6);
    text('Build minutes are at 92%', 260, 122, 15, '#7c2a14', 700);
    text('Builds pause at 100% unless you raise the limit.', 260, 146, 14, '#7c2a14');
  }
  [['Build minutes', '5,520 of 6,000', 0.92], ['Bandwidth', '310 of 1,000 GB', 0.31], ['Storage', '18 of 50 GB', 0.36], ['Edge requests', '4.1 of 10 million', 0.41]].forEach(([name, amount, share], i) => {
    const y = 116 + push + i * 84;
    text(name, 240, y, 16, '#18211e', 600);
    text(amount, 840, y + 1, 14, '#66736e', 400, 'right');
    box(240, y + 32, 600, 10, '#e4e9e7', 5);
    box(240, y + 32, Math.round(600 * share), 10, share > 0.9 ? '#c4532f' : '#2f7d64', 5);
  });
  text('Invoices', 240, 470 + push, 18, '#18211e', 700);
  [['February', '$48.00'], ['January', '$48.00'], ['December', '$41.20']].forEach(([month, amount], i) => {
    text(month, 240, 508 + push + i * 30, 14, '#18211e');
    text(amount, 840, 508 + push + i * 30, 14, '#18211e', 400, 'right');
  });
  return canvas;
}

export const samples = [['checkout.png', checkout], ['ferry-timetable.png', timetable], ['usage.png', usage],
  ['basket.png', basket], ['delivery.png', delivery], ['orders.png', orders]]
  .map(([name, draw]) => ({ name, load: async () => [draw(false), draw(true)] }));
