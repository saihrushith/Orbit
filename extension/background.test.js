const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const vm = require('node:vm');

const source = readFileSync(require.resolve('./background.js'), 'utf8');

function startWorker(fetch, queue = []) {
  const storage = { token: 'placeholder', own: 'work', queue };
  const worker = vm.createContext({
    importScripts() {},
    OrbitCore: { buildPayload: (_, events) => JSON.stringify(events) },
    crypto: { randomUUID },
    fetch,
    chrome: {
      storage: { local: {
        async get(keys) { return Object.fromEntries(keys.map(key => [key, structuredClone(storage[key])])); },
        async set(values) { Object.assign(storage, structuredClone(values)); }
      } },
      runtime: { onMessage: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
      alarms: { create() {}, onAlarm: { addListener() {} } }
    }
  });
  vm.runInContext(source, worker);
  return { worker, storage };
}

test('concurrent writes keep both events while offline', async () => {
  const { worker, storage } = startWorker(async () => ({ status: 503 }));
  await Promise.all([worker.addEvents([{ id: 'first' }]), worker.addEvents([{ id: 'second' }])]);
  assert.deepEqual(storage.queue.map(event => event.id), ['first', 'second']);
});

test('an acknowledgement removes only its batch, even after the queue wraps', async () => {
  let finish;
  let notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  const pending = new Promise(resolve => { finish = resolve; });
  let attempts = 0;
  const { worker, storage } = startWorker(async (_, request) => {
    attempts++;
    if (attempts > 1) return { status: 503 };
    assert.equal(JSON.parse(request.body).length, 200);
    assert.equal('queueId' in JSON.parse(request.body)[0], false);
    notifyStarted();
    return pending;
  }, Array.from({ length: 5000 }, (_, id) => ({ id })));
  const upload = worker.flush();
  await started;
  await worker.addEvents(Array.from({ length: 250 }, (_, id) => ({ id: 5000 + id })));
  finish({ status: 200 });
  await upload;
  assert.equal(storage.queue.length, 5000);
  assert.equal(storage.queue[0].id, 250);
  assert.equal(storage.queue.at(-1).id, 5249);
});
