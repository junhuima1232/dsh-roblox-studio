// Host-side contract test with mocked services: the Settings route actions,
// the active-selection lifecycle, and the agent runtime-context paragraph.
//
// Runs on plain Node with no harness packages installed: the web backend
// detects stale-revision refusals structurally, and the bridge is replaced by
// an in-memory double, so nothing spawns StudioMCP.
import assert from 'node:assert/strict'
import { RobloxStudioWebBackend, SETTINGS_ROUTE, installRobloxStudioWeb } from '../lib/web.js'
import { renderRuntimeContext } from '../lib/runtime-context.js'
import { ScriptSyncStatusCache } from '../lib/script-sync-status.js'

const NS = 'roblox-studio'

/** Fake Settings service: one descriptor plus revisioned writes. */
function fakeSettings(initial = {}) {
  const state = {
    revision: 3,
    value: {
      serverName: 'roblox',
      launcherCommand: '',
      activeStudioId: '',
      activeStudioLabel: '',
      refreshTimeoutMs: 20000,
      scriptSyncRoot: '',
      ...initial,
    },
  }
  return {
    state,
    writable: true,
    describe: () => [{ ns: NS, value: { ...state.value }, revision: state.revision, applies: 'live' }],
    async update(ns, patch, expectedRevision) {
      if (ns !== NS) throw new Error(`unknown namespace ${ns}`)
      if (expectedRevision !== undefined && expectedRevision !== state.revision) {
        const error = new Error('settings changed since it was read')
        error.name = 'SettingsConflictError'
        error.code = 'SETTINGS_CONFLICT'
        throw error
      }
      Object.assign(state.value, patch)
      state.revision += 1
    },
  }
}

/** Fake bridge: no child process, deterministic studio list. */
function fakeBridge(studios = [{ id: 'studio-a', name: 'Place A' }, { id: 'studio-b', name: 'Place B' }]) {
  let list = studios
  return {
    state: 'ready',
    lastError: undefined,
    timeoutMs: 20000,
    listCalls: 0,
    launcher: { description: 'fake-StudioMCP.exe' },
    snapshotStudios: () => list,
    async list(force = false) { this.listCalls += 1; return list },
    setLauncher() {},
    setStudios(next) { list = next },
  }
}

function fakeRes() {
  const out = { statusCode: 0, headers: {}, body: '' }
  return {
    setHeader(key, value) { out.headers[key.toLowerCase()] = value },
    writeHead(status) { out.statusCode = status },
    end(chunk) { if (chunk) out.body += chunk.toString('utf8') },
    out,
  }
}

function fakeReq(method, body, headers = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const stream = {
    method,
    headers: {
      'content-type': 'application/json',
      host: '127.0.0.1:53330',
      origin: 'http://127.0.0.1:53330',
      'sec-fetch-site': 'same-origin',
      ...headers,
    },
    async *[Symbol.asyncIterator]() { yield* chunks },
  }
  return stream
}

const settings = fakeSettings()
const bridge = fakeBridge()
const scriptSync = new ScriptSyncStatusCache(bridge)
const ctx = {
  settings,
  logger: { info() {}, warn() {} },
  inject(names, callback) { callback({ webServer: { register: (route) => { ctx.route = route; return () => {} } }, effect(fn) { fn() } }) },
}
const backend = new RobloxStudioWebBackend(ctx, NS, bridge, '0.5.0-test', scriptSync)

async function call(method, body, headers) {
  const res = fakeRes()
  await backend.handle(fakeReq(method, body, headers), res)
  return { status: res.out.statusCode, json: JSON.parse(res.out.body) }
}

let passed = 0
function ok(label, condition, detail = '') {
  assert.ok(condition, `${label}${detail ? `: ${detail}` : ''}`)
  passed += 1
  console.log(`  ok  ${label}`)
}

// --- route installation -----------------------------------------------------
installRobloxStudioWeb(ctx, backend)
ok('registers the exact Settings route', ctx.route?.kind === 'exact' && ctx.route?.path === SETTINGS_ROUTE)

// --- GET snapshot -----------------------------------------------------------
{
  const { status, json } = await call('GET')
  ok('GET returns 200', status === 200)
  ok('GET lists connected studios', json.value.studios.length === 2)
  ok('GET reports no active instance', json.value.active.studioId === '')
  ok('GET exposes the settings revision', json.value.settings.revision === settings.state.revision)
}

// --- activate ---------------------------------------------------------------
{
  const { status, json } = await call('POST', { action: 'activate', studioId: 'studio-b', expectedRevision: settings.state.revision })
  ok('activate returns 200', status === 200)
  ok('activate persists id', settings.state.value.activeStudioId === 'studio-b')
  ok('activate captures label', settings.state.value.activeStudioLabel === 'Place B')
  ok('activate marks the instance connected', json.value.active.stillConnected === true)

  const text = renderRuntimeContext(settings.state.value, bridge, scriptSync.get())
  ok('runtime context names the active studio', text.includes('studio-b'))
  ok('runtime context warns about the other instance', text.includes('Place A (studio-a)'))
  ok('runtime context tells the agent not to target others', /do not target other connected Studio instances/iu.test(text))
}

// --- stale revision ---------------------------------------------------------
{
  const { status, json } = await call('POST', { action: 'activate', studioId: 'studio-a', expectedRevision: 0 })
  ok('stale revision returns 409', status === 409)
  ok('stale revision reports settings-conflict', json.error.code === 'settings-conflict')
}

// --- unknown studio ---------------------------------------------------------
{
  const { status, json } = await call('POST', { action: 'activate', studioId: 'nope', expectedRevision: settings.state.revision })
  ok('unknown studio returns 400', status === 400)
  ok('unknown studio reports studio-not-found', json.error.code === 'studio-not-found')
}

// --- script sync directory --------------------------------------------------
{
  const { status } = await call('POST', { action: 'saveScriptSyncRoot', scriptSyncRoot: 'C:\\Users\\you\\Documents\\ROBLOX\\', expectedRevision: settings.state.revision })
  ok('saveScriptSyncRoot returns 200', status === 200)
  ok('saveScriptSyncRoot trims the trailing separator', settings.state.value.scriptSyncRoot === 'C:\\Users\\you\\Documents\\ROBLOX')

  const bad = await call('POST', { action: 'saveScriptSyncRoot', scriptSyncRoot: 'relative/path', expectedRevision: settings.state.revision })
  ok('relative sync root is rejected', bad.status === 400 && bad.json.error.code === 'action-failed')
}

// --- official Script Sync view ---------------------------------------------
{
  // Prime the cache without touching Studio: a fake entry, as a probe would leave it.
  scriptSync.entry = {
    studioId: 'studio-b',
    at: 1_700_000_000_000,
    roots: [{ path: 'ServerScriptService', className: 'ServerScriptService', status: 'SyncedAsRoot' }],
    errored: [],
    error: undefined,
  }
  const { status, json } = await call('GET')
  ok('GET carries the sync view', status === 200 && json.value.scriptSync.studioId === 'studio-b')
  ok('sync view lists the synced root', json.value.scriptSync.roots.length === 1)
  const text = renderRuntimeContext(settings.state.value, bridge, scriptSync.get())
  ok('runtime context explains Script Sync', text.includes('Official Script Sync is ACTIVE'))
  ok('runtime context prefers local files under the configured directory', text.includes('C:\\Users\\you\\Documents\\ROBLOX'))
}

// --- stale selection warning ------------------------------------------------
{
  bridge.setStudios([{ id: 'studio-a', name: 'Place A' }])
  const text = renderRuntimeContext(settings.state.value, bridge, { studioId: 'studio-b', at: 1, roots: [], errored: [] })
  ok('runtime context warns that the selection went stale', text.includes('WARNING: the selected studio_id is no longer connected'))
}

// --- clear ------------------------------------------------------------------
{
  const { json } = await call('POST', { action: 'clear', expectedRevision: settings.state.revision })
  ok('clear resets the selection', json.value.active.studioId === '')
  ok('cleared selection renders no runtime context', renderRuntimeContext(settings.state.value, bridge, scriptSync.get()) === '')
}

// --- request guards ---------------------------------------------------------
{
  const cross = await call('POST', { action: 'refresh' }, { origin: 'http://evil.example' })
  ok('cross-origin POST is rejected', cross.status === 403 && cross.json.error.code === 'origin-rejected')

  const badMethod = await call('DELETE')
  ok('unsupported method returns 405', badMethod.status === 405 && badMethod.json.error.code === 'method-not-allowed')

  const unknown = await call('POST', { action: 'sync' })
  ok('removed sync action is rejected', unknown.status === 400 && unknown.json.error.code === 'invalid-request')
}

// --- refresh action ---------------------------------------------------------
{
  const before = bridge.listCalls
  const { status, json } = await call('POST', { action: 'refresh' })
  ok('refresh returns 200', status === 200)
  ok('refresh bypasses the bridge cache', bridge.listCalls > before)
  ok('refresh returns the current list', json.value.studios.length === 1)
}

console.log(`\n${passed} assertions passed`)
