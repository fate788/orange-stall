export const RECIPES = Object.freeze({
  toast: Object.freeze({ name: '橙香吐司', side: 1.3, finish: 1.1, points: 100 }),
  pancake: Object.freeze({ name: '蜜橙松饼', side: 2.15, finish: 1.55, points: 120 }),
});

const TOAST = 'toast';
const PANCAKE = 'pancake';
const TURN_WINDOW = 4;
const READY_WINDOW = 5.4;
const DEPARTURE_TIME = 0.58;

function makeShift(id, name, description, duration, goal, arrivals) {
  const orders = arrivals.map(([arrival, recipe, patience], id) => Object.freeze({ id, arrival, recipe, patience }));
  return Object.freeze({ id, name, description, duration, goal, orders: Object.freeze(orders) });
}

export const SHIFTS = Object.freeze([
  makeShift('morning', '清晨开摊', '从第一份吐司开始，熟悉火候和上菜。', 60, 6, [
    [0, TOAST, 19], [4, PANCAKE, 18], [9, TOAST, 18], [15, PANCAKE, 17],
    [20, TOAST, 17], [26, PANCAKE, 17], [32, PANCAKE, 16], [39, TOAST, 16], [45, PANCAKE, 15],
  ]),
  makeShift('rush', '午间高峰', '客人更密集，两口锅一起用。', 75, 11, [
    [0, PANCAKE, 17], [1.8, TOAST, 15], [4, TOAST, 14], [7, PANCAKE, 16],
    [11, PANCAKE, 15], [14, TOAST, 14], [18, TOAST, 14], [21, PANCAKE, 14],
    [25, TOAST, 13], [29, PANCAKE, 14], [33, TOAST, 13], [37, PANCAKE, 14],
    [42, PANCAKE, 14], [46, TOAST, 13], [51, PANCAKE, 14], [56, TOAST, 13],
    [61, PANCAKE, 13], [65, TOAST, 10],
  ]),
]);

function signal(game, type, detail = {}) {
  return game.events.push({ type, ...detail });
}

function reject(game, reason, detail) {
  signal(game, reason, detail);
  return false;
}

function admitCustomers(game) {
  for (let seat = 0; seat < game.customers.length; seat += 1) {
    const next = game.shift.orders[game.nextOrder];
    if (!next || next.arrival > game.time || game.time >= game.shift.duration) break;
    if (game.customers[seat]) continue;
    game.nextOrder += 1;
    game.customers[seat] = { order: next, arrived: game.time, phase: 'waiting' };
    signal(game, 'arrive', { seat, recipe: next.recipe });
  }
}

export function createGame(shift = SHIFTS[0]) {
  const game = {
    shift, time: 0, status: 'playing', pans: [null, null], customers: [null, null, null], tray: null,
    nextOrder: 0, points: 0, served: 0, missed: 0, burned: 0, combo: 0, bestCombo: 0, events: [],
  };
  admitCustomers(game);
  return game;
}

function changePan(game, index, dish, phase, until) {
  game.pans[index] = { ...dish, phase, since: game.time, until };
  signal(game, phase, { pan: index, recipe: dish.recipe });
}

function updatePans(game) {
  for (const [index, dish] of game.pans.entries()) {
    if (!dish || game.time < dish.until) continue;
    if (dish.phase === 'first') changePan(game, index, dish, 'turn', game.time + TURN_WINDOW);
    if (dish.phase === 'second') changePan(game, index, dish, 'ready', game.time + READY_WINDOW);
    if (dish.phase === 'turn' || dish.phase === 'ready') {
      changePan(game, index, dish, 'burned', Infinity);
      game.combo = 0;
      game.burned += 1;
    }
  }
}

function updateCustomers(game) {
  for (const [seat, customer] of game.customers.entries()) {
    if (!customer) continue;
    if (customer.phase !== 'waiting' && game.time >= customer.until) game.customers[seat] = null;
    if (customer.phase === 'waiting' && game.time - customer.arrived >= customer.order.patience) {
      game.customers[seat] = { ...customer, phase: 'missed', until: game.time + DEPARTURE_TIME };
      game.combo = 0;
      game.missed += 1;
      signal(game, 'missed', { seat });
    }
  }
}

function finishShift(game) {
  game.status = game.served >= game.shift.goal ? 'passed' : 'ended';
  signal(game, game.status);
}

export function tickGame(game, seconds = 1 / 60) {
  if (game.status !== 'playing' || !Number.isFinite(seconds) || seconds <= 0) return game;
  const delta = Math.min(seconds, game.shift.duration - game.time);
  const slices = Math.max(1, Math.ceil(delta * 30));
  for (let i = 0; i < slices && game.status === 'playing'; i += 1) {
    game.time = Math.min(game.shift.duration, game.time + delta / slices);
    updatePans(game);
    updateCustomers(game);
    admitCustomers(game);
    const resolved = game.nextOrder === game.shift.orders.length && game.customers.every(customer => !customer);
    if (game.shift.duration - game.time < 0.00001 || resolved) finishShift(game);
  }
  return game;
}

export function prepareDish(game, recipe) {
  if (game.status !== 'playing' || !Object.hasOwn(RECIPES, recipe)) return false;
  const pan = game.pans.indexOf(null);
  if (pan < 0) return reject(game, 'pans-full');
  changePan(game, pan, { recipe }, 'first', game.time + RECIPES[recipe].side);
  return true;
}

export function usePan(game, pan) {
  if (game.status !== 'playing' || !Number.isInteger(pan)) return false;
  const dish = game.pans[pan];
  if (!dish) return reject(game, 'pan-empty', { pan });
  switch (dish.phase) {
    case 'turn':
      changePan(game, pan, dish, 'second', game.time + RECIPES[dish.recipe].finish);
      return true;
    case 'ready':
      if (game.tray) return reject(game, 'tray-full', { pan });
      game.tray = dish.recipe;
      game.pans[pan] = null;
      signal(game, 'plated', { pan, recipe: dish.recipe });
      return true;
    case 'burned':
      game.pans[pan] = null;
      signal(game, 'clear-pan', { pan });
      return true;
    default:
      return reject(game, 'still-cooking', { pan });
  }
}

export function clearTray(game) {
  if (game.status !== 'playing' || !game.tray) return false;
  game.tray = null;
  signal(game, 'clear-tray');
  return true;
}

export function serveCustomer(game, seat) {
  if (game.status !== 'playing' || !Number.isInteger(seat)) return false;
  const customer = game.customers[seat];
  if (customer?.phase !== 'waiting') return false;
  if (!game.tray) return reject(game, 'tray-empty', { seat });
  if (customer.order.recipe !== game.tray) return reject(game, 'wrong-order', { seat });

  const remaining = customer.order.patience + customer.arrived - game.time;
  const fast = remaining / customer.order.patience >= 0.48;
  game.combo += 1;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  game.served += 1;
  const points = RECIPES[game.tray].points + (fast ? 35 : 0) + Math.min(5, game.combo - 1) * 15;
  game.points += points;
  game.tray = null;
  game.customers[seat] = { ...customer, phase: 'served', until: game.time + DEPARTURE_TIME };
  signal(game, 'served', { seat, recipe: customer.order.recipe, fast, points });
  return true;
}

export function drainEvents(game) {
  return game.events.splice(0);
}
