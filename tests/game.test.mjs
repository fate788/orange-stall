import test from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, SHIFTS, clearTray, createGame, drainEvents, prepareDish, serveCustomer, tickGame, usePan } from '../game.mjs';

function cook(game, recipe, pan = 0) {
  assert.equal(prepareDish(game, recipe), true);
  tickGame(game, RECIPES[recipe].side + 0.08);
  assert.equal(game.pans[pan].phase, 'turn');
  assert.equal(usePan(game, pan), true);
  tickGame(game, RECIPES[recipe].finish + 0.08);
  assert.equal(game.pans[pan].phase, 'ready');
  assert.equal(usePan(game, pan), true);
}

test('two pans cook in parallel and remember which recipe each holds', () => {
  const game = createGame();
  assert.ok(prepareDish(game, 'toast'));
  assert.ok(prepareDish(game, 'pancake'));
  assert.equal(prepareDish(game, 'toast'), false);
  assert.equal(usePan(game, 0), false);
  tickGame(game, 1.4);
  assert.equal(game.pans[0].phase, 'turn');
  assert.equal(game.pans[1].phase, 'first');
  assert.equal(usePan(game, 0), true);
  tickGame(game, 1.2);
  assert.equal(game.pans[1].phase, 'turn');
  assert.equal(game.pans[0].phase, 'ready');
});

test('both sides have windows, food can burn, and burned pans can be cleared', () => {
  const game = createGame();
  prepareDish(game, 'toast');
  tickGame(game, 6);
  assert.equal(game.pans[0].phase, 'burned');
  assert.equal(game.burned, 1);
  assert.equal(usePan(game, 0), true);
  assert.equal(game.pans[0], null);
  prepareDish(game, 'toast');
  tickGame(game, 1.35);
  usePan(game, 0);
  tickGame(game, 7);
  assert.equal(game.pans[0].phase, 'burned');
  assert.equal(game.burned, 2);
});

test('serving the wrong customer keeps their order and the dish', () => {
  const game = createGame();
  cook(game, 'pancake');
  assert.equal(serveCustomer(game, 0), false);
  assert.equal(game.tray, 'pancake');
  assert.equal(game.customers[0].phase, 'waiting');
  assert.equal(drainEvents(game).at(-1).type, 'wrong-order');
  assert.ok(clearTray(game));
  assert.equal(game.tray, null);
});

test('service can earn a speed bonus and combo, a miss resets the combo', () => {
  const game = createGame();
  cook(game, 'toast');
  assert.ok(serveCustomer(game, 0));
  assert.equal(game.points, 135);
  tickGame(game, 1);
  cook(game, 'pancake');
  const seat = game.customers.findIndex(customer => customer?.order.recipe === 'pancake');
  assert.ok(serveCustomer(game, seat));
  assert.equal(game.points, 305);
  assert.equal(game.bestCombo, 2);
  tickGame(game, 24);
  assert.equal(game.combo, 0);
  assert.ok(game.missed > 0);
});

test('an occupied tray cannot take another dish from the pan', () => {
  const game = createGame();
  cook(game, 'toast');
  prepareDish(game, 'pancake');
  tickGame(game, 2.2);
  usePan(game, 0);
  tickGame(game, 1.6);
  assert.equal(usePan(game, 0), false);
  assert.equal(game.tray, 'toast');
  assert.equal(game.pans[0].phase, 'ready');
});

test('both shifts can pass in the designed time with ordinary legal actions', () => {
  for (const shift of SHIFTS) {
    const game = createGame(shift);
    while (game.status === 'playing') {
      const seat = game.customers.findIndex(customer => customer?.phase === 'waiting');
      if (seat < 0) tickGame(game, 0.15);
      else {
        const { recipe } = game.customers[seat].order;
        cook(game, recipe);
        assert.ok(serveCustomer(game, seat));
        tickGame(game, 0.65);
      }
    }
    assert.equal(game.status, 'passed');
    assert.ok(game.served >= shift.goal);
  }
});

test('an unattended shift closes and rejects input', () => {
  const game = createGame();
  tickGame(game, 65);
  assert.equal(game.status, 'ended');
  assert.equal(game.served, 0);
  assert.equal(prepareDish(game, 'toast'), false);
  assert.equal(serveCustomer(game, 0), false);
});
