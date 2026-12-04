/**
 * Minimal MCP stdio client for the Roblox Studio MCP server (StudioMCP.exe).
 *
 * The harness's own `dsh-mcp-client` instance holds one connection for the
 * model-facing `mcp__<server>__*` tools; this bridge holds a second, private
 * connection used only by the Settings UI to enumerate connected Studio
 * instances (`list_roblox_studios`). Roblox Studio MCP supports concurrent
 * stdio clients, so the two never contend.
 *
 * Protocol: newline-delimited JSON-RPC 2.0 over the child's stdin/stdout,
 * exactly as probed against StudioMCP.exe (initialize → notifications/
 * initialized → tools/call).
 * @module dsh-roblox-studio/studio-bridge
 */

import { spawn } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** How long a cached studio list stays fresh without an explicit refresh. */
const LIST_CACHE_MS = 3000

/** @typedef {{ id: string, name: string }} StudioInstance One connected Roblox Studio instance, normalized. */

/** Resolve how to launch the Studio MCP server. */
export function resolveLauncher(explicit) {
  if (typeof explicit === 'string' && explicit.trim().length > 0) {
    const target = explicit.trim()
    const useCmd = /\.(cmd|bat)$/iu.test(target)
    return {
      command: useCmd ? 'cmd.exe' : target,
      args: useCmd ? ['/c', target] : [],
      description: target,
    }
  }
  const wrapper = join(homedir(), '.dsh', 'roblox-studio-mcp.cmd')
  if (existsSync(wrapper)) {
    return { command: 'cmd.exe', args: ['/c', wrapper], description: wrapper }
  }
  const localAppData = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local')
  const versionsRoot = join(localAppData, 'Roblox', 'Versions')
  if (existsSync(versionsRoot)) {
    let best
    for (const entry of readdirSync(versionsRoot)) {
      if (!/^version-/u.test(entry)) continue
      const exe = join(versionsRoot, entry, 'StudioMCP.exe')
      if (!existsSync(exe)) continue
      const mtime = statSync(exe).mtimeMs
      if (best === undefined || mtime > best.mtime) best = { exe, mtime }
    }
    if (best !== undefined) {
      return { command: best.exe, args: [], description: best.exe }
    }
  }
  return undefined
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Normalize whatever list_roblox_studios returned into StudioInstance rows. */
export function normalizeStudios(payload) {
  const rows = []
  const push = (entry) => {
    if (!isRecord(entry)) return
    const id = entry.id ?? entry.studioId ?? entry.studio_id
    if (id === undefined || id === null || String(id).length === 0) return
    rows.push({ id: String(id), name: String(entry.name ?? entry.title ?? id) })
  }
  let source = payload
  if (isRecord(source) && Array.isArray(source.studios)) source = source.studios
  if (Array.isArray(source)) {
    for (const entry of source) push(entry)
  } else if (isRecord(source)) {
    push(source)
  }
  const seen = new Set()
  return rows.filter((row) => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
}

/**
 * Stateful bridge to the Roblox Studio MCP server: lazy spawn, one-shot
 * initialize, cached `list_roblox_studios`, auto-reconnect after child exit.
 */
export class StudioBridge {
  constructor(options = {}) {
    this.launcher = resolveLauncher(options.launcherCommand)
    this.timeoutMs = options.timeoutMs ?? 20000
    this.child = undefined
    this.nextId = 1
    this.pending = new Map()
    this.initPromise = undefined
    this.buffer = ''
    this.initialized = false
    this.state = 'idle'
    this.lastError = undefined
    this.lastList = { at: 0, studios: [] }
  }

  /** Non-blocking view of the most recent known studio list. */
  snapshotStudios() {
    return this.lastList.studios
  }

  /**
   * Re-resolve the launcher after a live `launcherCommand` change.
   *
   * The config field is volatile, so the running instance keeps receiving
   * writes; dropping the current child is the only way a new executable or
   * wrapper path can take effect.
   * @param explicit - the configured launcher path; empty means auto-detect.
   */
  setLauncher(explicit) {
    const next = resolveLauncher(explicit)
    const current = this.launcher
    const same = current === next
      || (current !== undefined && next !== undefined
        && current.command === next.command
        && current.args.length === next.args.length
        && current.args.every((arg, index) => arg === next.args[index]))
    if (same) return
    this._resetChild()
    this.launcher = next
    this.state = 'idle'
    this.lastError = undefined
  }

  _spawn() {
    if (this.child !== undefined) return
    if (this.launcher === undefined) {
      const error = new Error(
        'Roblox Studio MCP server not found: install the Roblox Studio MCP plugin, or set launcherCommand in Settings.',
      )
      this.state = 'error'
      this.lastError = error.message
      throw error
    }
    this.state = 'connecting'
    this.buffer = ''
    this.initialized = false
    const child = spawn(this.launcher.command, this.launcher.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.child = child
    child.stdout.on('data', (chunk) => this._onStdout(chunk))
    child.stderr.on('data', () => {})
    child.on('error', (error) => this._onExit(new Error(`failed to start StudioMCP: ${error.message}`)))
    child.on('exit', () => this._onExit(new Error('StudioMCP exited')))
  }

  _onExit(error) {
    if (this.child === undefined) return
    this.child = undefined
    this.initialized = false
    this.buffer = ''
    if (this.state !== 'error') this.state = 'idle'
    this.lastError = error.message
    for (const entry of this.pending.values()) entry.reject(error)
    this.pending.clear()
  }

  _onStdout(chunk) {
    this.buffer += chunk.toString('utf8')
    let index
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line.length === 0) continue
      let message
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      if (message === null || typeof message !== 'object') continue
      const entry = message.id === undefined ? undefined : this.pending.get(message.id)
      if (entry === undefined) continue
      this.pending.delete(message.id)
      clearTimeout(entry.timer)
      if (message.error !== undefined) entry.reject(new Error(message.error.message ?? 'MCP request failed'))
      else entry.resolve(message.result)
    }
  }

  _request(method, params) {
    if (this.child === undefined) throw new Error('bridge is not connected')
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`timed out waiting for ${method}`))
      }, this.timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  }

  async _ensure() {
    this._spawn()
    if (this.initialized) return
    // Memoize so concurrent callTool bursts share one initialize handshake.
    if (this.initPromise === undefined) {
      this.initPromise = (async () => {
        await this._request('initialize', {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'dsh-roblox-studio', version: '0.3.0' },
        })
        if (this.child === undefined) throw new Error('bridge is not connected')
        this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
        this.initialized = true
        this.state = 'ready'
        this.lastError = undefined
      })()
      this.initPromise.catch(() => {}).finally(() => { this.initPromise = undefined })
    }
    return this.initPromise
  }

  /** Extract the joined text content of a tools/call result; throws when isError. */
  _contentText(result) {
    if (!isRecord(result) || !Array.isArray(result.content)) throw new Error('unexpected MCP result shape')
    const text = result.content
      .filter((entry) => isRecord(entry) && entry.type === 'text')
      .map((entry) => entry.text)
      .join('\n')
    if (result.isError === true) throw new Error(text.trim().length > 0 ? text.trim() : 'MCP tool call failed')
    return text
  }

  /**
   * Call one MCP tool on the bridge's own connection.
   *
   * Retries transient failures: StudioMCP answers `isError` ("unable to reach
   * Roblox Studio") in the first moments after initialize while its channel to
   * Studio settles; transport failures restart the child.
   * @param name - MCP tool name (e.g. 'execute_luau', 'script_read').
   * @param args - tool arguments (pass studio_id to target the active Studio).
   */
  async callTool(name, args = {}) {
    let lastError
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => { setTimeout(resolve, 350 * attempt) })
      try {
        await this._ensure()
        const result = await this._request('tools/call', { name, arguments: args })
        return this._contentText(result)
      } catch (error) {
        lastError = error
        const message = String(error?.message ?? error)
        const transient = /unable to reach roblox studio/iu.test(message)
        if (transient) continue // same child; the Studio channel is still settling
        const transportGone = this.child === undefined || this.child.exitCode !== null || this.child.killed
        if (transportGone) {
          this._resetChild()
          continue
        }
        throw error // logical failure (script not found, bad args, …): surface now
      }
    }
    throw lastError
  }

  /**
   * List connected Studio instances.
   * @param force - bypass the short cache and re-query the server.
   */
  async list(force = false) {
    if (!force && Date.now() - this.lastList.at < LIST_CACHE_MS && this.state === 'ready') {
      return this.lastList.studios
    }
    try {
      let payload = await this.callTool('list_roblox_studios', {})
      try {
        payload = JSON.parse(payload)
        if (typeof payload === 'string') payload = JSON.parse(payload)
      } catch {
        // fall through with the raw text
      }
      const studios = normalizeStudios(payload)
      this.lastList = { at: Date.now(), studios }
      this.state = 'ready'
      this.lastError = undefined
      return studios
    } catch (error) {
      this.state = 'error'
      this.lastError = error instanceof Error ? error.message : String(error)
      throw error
    }
  }

  /** Kill the launcher child and its whole process tree (cmd.exe wraps StudioMCP.exe). */
  _killTree(child) {
    try {
      child.stdin?.end()
    } catch { /* already closed */ }
    if (process.platform === 'win32' && child.pid !== undefined) {
      try {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).unref()
        return
      } catch { /* fall through to kill */ }
    }
    child.kill()
  }

  _resetChild() {
    if (this.child !== undefined) {
      const child = this.child
      this.child = undefined
      this.initialized = false
      this._killTree(child)
    }
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('bridge reset'))
    }
    this.pending.clear()
  }

  /** Kill the child and reject in-flight work. */
  dispose() {
    if (this.child !== undefined) {
      const child = this.child
      this.child = undefined
      this.initialized = false
      this._killTree(child)
    }
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('bridge disposed'))
    }
    this.pending.clear()
    this.state = 'idle'
  }
}
