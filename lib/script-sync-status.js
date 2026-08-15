/**
 * Visibility into Studio's official Script Sync (right-click → "Sync to…").
 *
 * The official sync itself has no MCP API — but its per-instance state is
 * queryable from the edit DataModel via InstanceFileSyncService
 * (PluginSecurity, reachable from execute_luau). This module probes that
 * service on the active Studio instance and caches the answer so
 *   - the Settings page can render a live status panel, and
 *   - the agent runtime context can point file-first workflows at the
 *     locally synced directories instead of editing through MCP.
 * @module dsh-roblox-studio/script-sync-status
 */

/** Luau run in Studio (edit DataModel): every file-sync-tracked instance with its status. */
const PROBE_LUAU = [
  'local HttpService = game:GetService("HttpService")',
  'local ok, err = pcall(function()',
  '\tlocal ifs = game:GetService("InstanceFileSyncService")',
  '\tlocal rows = {}',
  '\tfor _, inst in ipairs(ifs:GetAllInstances()) do',
  '\t\ttable.insert(rows, {',
  '\t\t\tp = inst:GetFullName(),',
  '\t\t\tc = inst.ClassName,',
  '\t\t\ts = tostring(ifs:GetStatus(inst).Name),',
  '\t\t})',
  '\tend',
  '\treturn rows',
  'end)',
  'if not ok then',
  '\treturn HttpService:JSONEncode({ ok = false, err = tostring(err) })',
  'end',
  'return HttpService:JSONEncode({ ok = true, rows = rows })',
].join('\n')

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseProbe(text) {
  let data
  try {
    data = JSON.parse(String(text ?? ''))
  } catch (error) {
    throw new Error(`script-sync probe returned invalid JSON: ${error.message}`)
  }
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    } catch {
      throw new Error('script-sync probe returned double-encoded but invalid JSON')
    }
  }
  if (!isRecord(data)) throw new Error('script-sync probe returned an unexpected shape')
  if (data.ok !== true) throw new Error(String(data.err ?? 'InstanceFileSyncService query failed'))
  const rows = []
  for (const row of Array.isArray(data.rows) ? data.rows : []) {
    if (!isRecord(row) || typeof row.p !== 'string') continue
    rows.push({
      path: row.p,
      className: typeof row.c === 'string' ? row.c : '',
      status: typeof row.s === 'string' ? row.s : 'Unknown',
    })
  }
  return rows
}

/**
 * TTL cache of the active instance's official Script Sync state.
 * Refreshed by the Settings route hits, settings changes, and a slow interval;
 * read synchronously by the runtime-context renderer.
 */
export class ScriptSyncStatusCache {
  constructor(bridge, options = {}) {
    this.bridge = bridge
    this.ttlMs = options.ttlMs ?? 45000
    this.staleAfterErrorMs = options.staleAfterErrorMs ?? 15000
    this.entry = { studioId: '', at: 0, roots: [], errored: [], error: undefined }
    this.refreshing = undefined
  }

  /** Non-blocking view for renderers: { studioId, at, roots, errored, error }. */
  get() {
    return this.entry
  }

  isFresh(studioId, now = Date.now()) {
    return this.entry.studioId === studioId
      && (now - this.entry.at) < (this.entry.error === undefined ? this.ttlMs : this.staleAfterErrorMs)
  }

  /** Query the given Studio instance; concurrent callers share one round-trip. */
  async refresh(studioId) {
    const id = String(studioId ?? '')
    if (id.length === 0) {
      this.entry = { studioId: '', at: Date.now(), roots: [], errored: [], error: undefined }
      return this.entry
    }
    if (this.refreshing !== undefined) return this.refreshing
    this.refreshing = (async () => {
      try {
        const text = await this.bridge.callTool('execute_luau', {
          code: PROBE_LUAU,
          datamodel_type: 'Edit',
          studio_id: id,
        })
        const rows = parseProbe(text)
        this.entry = {
          studioId: id,
          at: Date.now(),
          roots: rows.filter((row) => row.status === 'SyncedAsRoot'),
          errored: rows.filter((row) => row.status === 'Errored' || row.status === 'AncestorErrored'),
          error: undefined,
        }
      } catch (error) {
        this.entry = {
          studioId: id,
          at: Date.now(),
          roots: [],
          errored: [],
          error: error instanceof Error ? error.message : String(error),
        }
      }
      this.refreshing = undefined
      return this.entry
    })()
    return this.refreshing
  }

  /** Refresh only when the cached answer for this studio went stale. */
  async ensure(studioId) {
    if (!this.isFresh(String(studioId ?? ''))) await this.refresh(studioId)
    return this.entry
  }
}

/**
 * Runtime-context paragraph describing the official sync state for agents.
 * Empty string when there is nothing useful to say (no active studio / no roots).
 */
export function renderScriptSyncContext(cacheEntry, scriptSyncRoot) {
  if (cacheEntry === undefined || cacheEntry.studioId.length === 0) return ''
  if (cacheEntry.error !== undefined && cacheEntry.roots.length === 0) return ''
  if (cacheEntry.roots.length === 0) return ''
  const lines = [
    `Official Script Sync is ACTIVE on this Studio instance (set up via Explorer right-click → "Sync to…"). Synced roots: ${cacheEntry.roots.map((row) => row.path).join('; ')}.`,
  ]
  if (cacheEntry.errored.length > 0) {
    lines.push(`Script Sync problems detected on: ${cacheEntry.errored.map((row) => `${row.path} (${row.status})`).join('; ')} — tell the user to resolve the sync conflict in Studio before relying on disk edits for those trees.`)
  }
  const root = String(scriptSyncRoot ?? '').trim()
  if (root.length > 0) {
    lines.push(
      `The user keeps the synced local files under "${root}". For scripts inside the synced roots, PREFER editing the local Rojo-style files directly (*.server.luau / *.client.luau / *.local.luau / *.legacy.luau / *.luau; script-with-children → folder/init.*.luau) — Studio's Script Sync applies disk changes back into Studio in real time, which is faster and conflict-safer than writing through MCP tools.`,
    )
  } else {
    lines.push(
      'The local directory for these synced files is not configured in Settings → Roblox Studio; ask the user where the sync folder lives before editing files on disk.',
    )
  }
  return lines.join('\n')
}
