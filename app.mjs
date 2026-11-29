import { RECIPES, SHIFTS, clearTray, createGame, drainEvents, prepareDish, serveCustomer, tickGame, usePan } from './game.mjs';

const byId = id => document.getElementById(id);
const board = byId('board');
const start = byId('start');
const primaryText = byId('overlay-title');
const notice = byId('instruction');
const motion = byId('motion');
const prepButtons = [...document.querySelectorAll('[data-prep]')];
const panButtons = [...document.querySelectorAll('[data-pan]')];
const shiftButtons = [...document.querySelectorAll('[data-shift]')];
const tray = byId('tray');
const trayDish = tray.querySelector('.dish');
const discard = byId('discard');
const storedRecord = 'orange-stall:records:v1';
const storedMotion = 'orange-stall:motion:v1';
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const PAN_LABELS = { empty: '空锅', first: '第一面在煎', turn: '现在翻面', second: '在煎另一面', ready: '现在出锅', burned: '焦糊 · 清锅' };
const KEYMAP = { Digit1: ['prep', 'toast'], Digit2: ['prep', 'pancake'], KeyQ: ['pan', 0], KeyW: ['pan', 1], KeyA: ['seat', 0], KeyS: ['seat', 1], KeyD: ['seat', 2] };

board.tabIndex = -1;
const queue = byId('queue');
const seats = ['A', 'S', 'D'].map((key, index) => {
  const seat = document.createElement('button');
  seat.className = 'customer';
  seat.type = 'button';
  seat.dataset.seat = index;
  seat.setAttribute('aria-keyshortcuts', key);
  seat.innerHTML = '<span class="ticket"><span class="dish" aria-hidden="true"></span><strong></strong><span class="patience" aria-hidden="true"><i></i></span><small class="order-time" aria-hidden="true"></small></span><span class="portrait" aria-hidden="true"></span>';
  queue.append(seat);
  return seat;
});

function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch { /* The game also runs without persistent storage. */ }
}

function getRecords() {
  try {
    const parsed = JSON.parse(readStorage(storedRecord));
    return parsed && !Array.isArray(parsed) && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

const records = getRecords();
const urlShift = Number(new URLSearchParams(location.search).get('shift')) - 1;
let shiftIndex = SHIFTS[urlShift] ? urlShift : 0;
let game = createGame(SHIFTS[shiftIndex]);
let view = 'intro';
let lastFrame;
let messageUntil = 0;

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function setLabel(node, value) {
  if (node.getAttribute('aria-label') !== value) node.setAttribute('aria-label', value);
}

function setDish(node, recipe) {
  const appearance = recipe ? `dish ${recipe}` : 'dish';
  if (node.className !== appearance) node.className = appearance;
  node.hidden = !recipe;
}

function setMessage(text, duration = 2.4, error = false) {
  setText(notice, text);
  notice.dataset.error = error ? 'yes' : 'no';
  messageUntil = game.time + duration;
}

function displayTime(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function freshGame() {
  game = createGame(SHIFTS[shiftIndex]);
  drainEvents(game);
  lastFrame = undefined;
  messageUntil = 0;
  seats.forEach(seat => delete seat.dataset.order);
}

function updateShifts() {
  shiftButtons.forEach((button, index) => {
    const best = records[SHIFTS[index].id];
    const label = button.querySelector('.record');
    button.setAttribute('aria-current', String(index === shiftIndex));
    label.hidden = !Number.isSafeInteger(best?.points);
    if (!label.hidden) setText(label, `最高 ${best.points}`);
  });
}

function selectShift(index, focus = true) {
  if (!SHIFTS[index]) return;
  shiftIndex = index;
  const url = new URL(location.href);
  url.searchParams.set('shift', String(index + 1));
  try { history.replaceState(null, '', url); } catch { /* Local file links may restrict changing the address. */ }
  freshGame();
  updateShifts();
  setView('intro', focus);
}

function showOverlay({ label, title, copy, primary, secondary = '', result = '' }) {
  setText(byId('overlay-label'), label);
  setText(primaryText, title);
  setText(byId('overlay-copy'), copy);
  setText(start, primary);
  byId('secondary').hidden = !secondary;
  setText(byId('secondary'), secondary);
  byId('overlay-result').hidden = !result;
  setText(byId('overlay-result'), result);
}

function setView(next, focus = true) {
  view = next;
  board.dataset.state = next;
  byId('overlay').hidden = next === 'playing';
  byId('pause').disabled = next !== 'playing' && next !== 'paused';
  if (next === 'intro') showOverlay({
    label: game.shift.name, title: '橘子小摊',
    copy: shiftIndex === 0 ? '给市集客人煎吐司和松饼。看准火候翻面，趁热出锅，点客人上菜。' : '开锅迎接午间高峰。两口锅可以同时煎，连续上对菜还有额外得分。',
    primary: '开始营业',
  });
  if (next === 'paused') showOverlay({ label: game.shift.name, title: '歇一会儿', copy: '计时已暂停，锅里的点心和客人的订单都会等你。', primary: '继续营业', secondary: '重开本班次' });
  if (next === 'result') {
    const passed = game.status === 'passed';
    const nextShift = passed && shiftIndex === 0;
    showOverlay({
      label: game.shift.name, title: passed ? '顺利收摊' : '今日打烊',
      copy: passed ? `完成 ${game.served} 单，达到本班次的目标。` : `完成 ${game.served} 单，距离目标还差 ${game.shift.goal - game.served} 单。`,
      result: `得分 ${game.points} · 最长连击 ${game.bestCombo} · 烧焦 ${game.burned} 份`,
      primary: nextShift ? '挑战午间高峰' : '再来一局', secondary: nextShift ? '重玩清晨' : '',
    });
  }
  if (next === 'intro') setMessage('备料下锅，等提示翻面，再出锅上菜。', 0);
  if (next === 'playing') lastFrame = undefined;
  render();
  if (focus) (next === 'playing' ? board : start).focus({ preventScroll: true });
}

function beginShift() {
  freshGame();
  setView('playing');
  setMessage(`第一位客人点了${RECIPES[game.customers[0].order.recipe].name}，先点备料。`, 6);
}

function pauseShift() {
  if (view === 'playing') setView('paused');
  else if (view === 'paused') setView('playing');
}

function settle() {
  const best = records[game.shift.id];
  if (!Number.isSafeInteger(best?.points) || game.points > best.points || game.points === best.points && game.served > (best.served ?? 0)) {
    records[game.shift.id] = { points: game.points, served: game.served };
    writeStorage(storedRecord, JSON.stringify(records));
  }
  updateShifts();
  setView('result');
}

function drawCustomer(seat, index) {
  const customer = game.customers[index];
  const phase = customer?.phase ?? 'empty';
  if (seat.dataset.phase !== phase) seat.dataset.phase = phase;
  seat.disabled = view !== 'playing' || phase !== 'waiting';
  if (!customer) {
    setLabel(seat, `顾客 ${index + 1}，空位`);
    seat.dataset.match = 'no';
    seat.dataset.urgent = 'no';
    return;
  }
  const { order, arrived } = customer;
  const remaining = Math.max(0, order.patience + arrived - game.time);
  if (seat.dataset.order !== String(order.id)) {
    seat.dataset.order = String(order.id);
    seat.querySelector('.portrait').innerHTML = `<span class="guest" data-kind="${order.id % 6}"><span class="guest-body"></span><span class="face"><span class="hair"></span><i class="eye left"></i><i class="eye right"></i><i class="cheek left"></i><i class="cheek right"></i><i class="mouth"></i></span></span>`;
    setDish(seat.querySelector('.dish'), order.recipe);
  }
  const name = RECIPES[order.recipe].name;
  setText(seat.querySelector('strong'), phase === 'served' ? '谢谢招待！' : phase === 'missed' ? '客人离开' : name);
  setText(seat.querySelector('.order-time'), phase === 'waiting' ? `${Math.ceil(remaining)}秒` : '');
  seat.querySelector('.patience').style.setProperty('--meter', phase === 'waiting' ? remaining / order.patience : 1);
  seat.dataset.urgent = phase === 'waiting' && remaining < 4.5 ? 'yes' : 'no';
  seat.dataset.match = phase === 'waiting' && order.recipe === game.tray ? 'yes' : 'no';
  setLabel(seat, `顾客 ${index + 1}，${phase === 'waiting' ? `${name}，${Math.ceil(remaining)} 秒` : phase === 'served' ? '已上菜' : '已离开'}`);
}

function drawPan(button, index) {
  const pan = game.pans[index];
  const phase = pan?.phase ?? 'empty';
  if (button.dataset.phase !== phase) button.dataset.phase = phase;
  button.disabled = view !== 'playing' || !pan;
  setText(button.querySelector('strong'), PAN_LABELS[phase]);
  const dish = button.querySelector('.dish');
  setDish(dish, pan?.recipe);
  if (pan && Number.isFinite(pan.until)) {
    const amount = (game.time - pan.since) / (pan.until - pan.since);
    const meter = phase === 'first' || phase === 'second' ? amount : 1 - amount;
    button.querySelector('.heat').style.setProperty('--meter', Math.max(0, Math.min(1, meter)));
  }
  setLabel(button, `${index + 1} 号锅，${pan ? RECIPES[pan.recipe].name + '，' : ''}${PAN_LABELS[phase]}`);
}

function render() {
  const remaining = Math.max(0, game.shift.duration - game.time);
  setText(byId('shift-name'), game.shift.name);
  setText(byId('clock'), displayTime(remaining));
  byId('clock').classList.toggle('clock-urgent', remaining < 10);
  setText(byId('served'), String(game.served));
  setText(byId('goal'), `/ ${game.shift.goal}`);
  setText(byId('points'), String(game.points));
  const combo = byId('combo');
  combo.hidden = game.combo < 2;
  setText(combo, game.combo < 2 ? '' : `${game.combo} 连击`);
  seats.forEach(drawCustomer);
  panButtons.forEach(drawPan);

  const firstOrder = game.customers.find(customer => customer?.phase === 'waiting');
  for (const prep of prepButtons) {
    prep.disabled = view !== 'playing';
    prep.dataset.suggested = (firstOrder && game.served === 0 && game.pans.every(pan => !pan) && !game.tray && firstOrder.order.recipe === prep.dataset.prep) ? 'yes' : 'no';
  }
  tray.dataset.full = game.tray ? 'true' : 'false';
  setDish(trayDish, game.tray);
  setText(byId('tray-label'), game.tray ? RECIPES[game.tray].name : '空托盘');
  discard.hidden = !game.tray;
  discard.disabled = view !== 'playing';
}

const ERRORS = {
  'pans-full': '两口锅都在用，先翻面、出锅或清锅。',
  'pan-empty': '空锅。先点一种点心备料。',
  'tray-full': '托盘已经有点心，先端给客人。',
  'still-cooking': '还没到火候，等锅面提示。',
  'tray-empty': '托盘是空的。先把熟的点心出锅。',
  'wrong-order': '点心对不上，看看客人票上的名字。',
};

function announce(events) {
  for (const event of events) {
    const recipe = RECIPES[event.recipe]?.name;
    if (ERRORS[event.type]) setMessage(ERRORS[event.type], 2.5, true);
    if (event.type === 'first') setMessage(`${recipe}已下锅，等提示再翻面。`);
    if (event.type === 'turn') setMessage(`${recipe}可以翻面了，轻点 ${event.pan + 1} 号锅。`, 3.3);
    if (event.type === 'second') setMessage(`${recipe}已翻面，等另一面煎熟。`);
    if (event.type === 'ready') setMessage(`${recipe}熟了，轻点 ${event.pan + 1} 号锅端到托盘。`, 3);
    if (event.type === 'plated') setMessage(`${recipe}在托盘上，点对应的客人上菜。`, 3.4);
    if (event.type === 'served') setMessage(`上菜成功，${event.fast ? '快速上菜 ' : ''}+${event.points} 分。`);
    if (event.type === 'missed') setMessage('一位客人等不及离开了。', 2.2, true);
    if (event.type === 'burned') setMessage(`${recipe}焦了，点 ${event.pan + 1} 号锅清理。`, 2.9, true);
  }
}

function perform(kind, value) {
  if (view !== 'playing') return;
  if (kind === 'prep') prepareDish(game, value);
  if (kind === 'pan') usePan(game, value);
  if (kind === 'seat') serveCustomer(game, value);
  if (kind === 'discard') clearTray(game);
  announce(drainEvents(game));
  render();
}

function frame(now) {
  const seconds = lastFrame === undefined ? 0 : Math.max(0, Math.min(0.1, (now - lastFrame) / 1000));
  lastFrame = now;
  if (view === 'playing') {
    tickGame(game, seconds);
    announce(drainEvents(game));
    if (game.time >= messageUntil) setMessage(game.tray ? '托盘有点心，点对应的客人上菜。' : '看看客人点了什么，空锅可以备料。', 3.8);
    if (game.status === 'playing') render();
    else settle();
  }
  requestAnimationFrame(frame);
}

for (const prep of prepButtons) prep.addEventListener('click', () => perform('prep', prep.dataset.prep));
panButtons.forEach((pan, index) => pan.addEventListener('click', () => perform('pan', index)));
seats.forEach((seat, index) => seat.addEventListener('click', () => perform('seat', index)));
discard.addEventListener('click', () => perform('discard'));
byId('pause').addEventListener('click', pauseShift);
start.addEventListener('click', () => {
  if (view === 'paused') setView('playing');
  else if (view === 'result' && game.status === 'passed' && shiftIndex === 0) selectShift(1);
  else beginShift();
});
byId('secondary').addEventListener('click', beginShift);
shiftButtons.forEach((button, index) => button.addEventListener('click', () => selectShift(index, false)));

document.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target === motion) return;
  if (event.code === 'Escape') {
    pauseShift();
    return;
  }
  const command = Object.hasOwn(KEYMAP, event.code) ? KEYMAP[event.code] : undefined;
  if (view !== 'playing' || !command) return;
  event.preventDefault();
  perform(...command);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && view === 'playing') setView('paused', false);
});

function applyMotion(enabled) {
  motion.checked = enabled;
  document.documentElement.dataset.motion = enabled ? 'reduced' : 'normal';
}
const motionPref = readStorage(storedMotion);
applyMotion(motionPref === null ? motionQuery.matches : motionPref === 'true');
motion.addEventListener('change', () => {
  applyMotion(motion.checked);
  writeStorage(storedMotion, String(motion.checked));
});
motionQuery.addEventListener('change', event => {
  if (readStorage(storedMotion) === null) applyMotion(event.matches);
});

updateShifts();
setView('intro', false);
requestAnimationFrame(frame);
