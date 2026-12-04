/**
 * Same-origin Settings route for the Roblox Studio section: snapshot of the
 * connected Studio instances plus the active selection, and explicit refresh /
 * activate / clear actions. Modeled on the dsh-vision-toolkit web contract.
 * @module dsh-roblox-studio/web
 */

/** Exact route used by the browser Settings page. */
export const SETTINGS_ROUTE = '/_dsh/roblox-studio/settings'

/** Whether an update failure is a stale-revision refusal from the Settings service. */
function isSettingsConflict(error) {
  // The Settings service namespaces a structural code; match it without
  // importing the shipped package so the route stays testable on its own.
  return error instanceof Error && (error.code === 'SETTINGS_CONFLICT' || error.name === 'SettingsConflictError')
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function responseJson(res, status, body) {
  const bytes = Buffer.from(JSON.stringify(body))
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Length', String(bytes.length))
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  res.writeHead(status)
  res.end(bytes)
}

function requestError(res, status, code, message) {
  responseJson(res, status, { ok: false, error: { code, message } })
}

function sameOriginPost(req) {
  const fetchSite = req.headers['sec-fetch-site']
  if (fetchSite === 'cross-site') return false
  const origin = req.headers.origin
  if (origin === undefined) return fetchSite === 'same-origin' || fetchSite === 'same-site' || fetchSite === 'none'
  const host = req.headers.host
  if (host === undefined) return false
  try {
    const parsed = new URL(origin)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host === host
  } catch {
    return false
  }
}

async function readJson(req, maxBytes = 32 * 1024) {
  const contentType = req.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') throw new TypeError('Content-Type must be application/json')
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += part.length
    if (bytes > maxBytes) throw new RangeError(`request body exceeds ${maxBytes} bytes`)
    chunks.push(part)
  }
  if (chunks.length === 0) throw new TypeError('request body is empty')
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function publicMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

/** Backend handling the exact Settings route. */
export class RobloxStudioWebBackend {
  /**
   * @param ctx - plugin context (settings service, logger).
   * @param namespace - the plugin's settings namespace.
   * @param bridge - the Studio MCP bridge.
   * @param pluginVersion - version string surfaced in the snapshot.
   * @param scriptSync - ScriptSyncStatusCache for the official sync state (optional in tests).
   */
  constructor(ctx, namespace, bridge, pluginVersion, scriptSync = undefined) {
    this.ctx = ctx
    this.namespace = namespace
    this.bridge = bridge
    this.pluginVersion = pluginVersion
    this.scriptSync = scriptSync
  }

  descriptor() {
    const descriptor = this.ctx.settings.describe().find((row) => row.ns === this.namespace)
    if (descriptor === undefined) throw new Error('roblox-studio Settings namespace is not registered')
    return descriptor
  }

  async snapshot(studios) {
    const descriptor = this.descriptor()
    const value = descriptor.value
    const list = studios ?? this.bridge.snapshotStudios()
    const activeId = String(value.activeStudioId ?? '')
    const listKnown = studios !== undefined || this.bridge.state === 'ready'
    const active = activeId.length === 0
      ? { studioId: '', label: '', stillConnected: null }
      : {
          studioId: activeId,
          label: String(value.activeStudioLabel ?? ''),
          stillConnected: listKnown ? list.some((row) => row.id === activeId) : null,
        }
    let scriptSyncView
    if (this.scriptSync === undefined || activeId.length === 0) {
      scriptSyncView = { studioId: activeId, at: null, roots: [], errored: [], error: undefined }
    } else {
      const entry = await this.scriptSync.ensure(activeId)
      scriptSyncView = {
        studioId: entry.studioId,
        at: entry.at,
        roots: entry.roots,
        errored: entry.errored,
        error: entry.error,
      }
    }
    return {
      schemaVersion: 1,
      pluginVersion: this.pluginVersion,
      writable: this.ctx.settings.writable,
      serverName: String(value.serverName ?? 'roblox'),
      settings: {
        value,
        revision: descriptor.revision,
        applies: 'live',
      },
      launcher: this.bridge.launcher === undefined ? null : { description: this.bridge.launcher.description },
      bridge: {
        state: this.bridge.state,
        error: this.bridge.lastError,
      },
      studios: list,
      active,
      scriptSync: scriptSyncView,
    }
  }

  async handle(req, res) {
    if (req.method === 'GET') {
      try {
        let studios
        try {
          studios = await this.bridge.list()
        } catch {
          // Snapshot still renders; bridge carries the failure detail.
        }
        responseJson(res, 200, { ok: true, value: await this.snapshot(studios) })
      } catch (error) {
        this.ctx.logger.warn('dsh-roblox-studio Settings snapshot failed: %s', publicMessage(error))
        requestError(res, 503, 'settings-unavailable', 'Roblox Studio Settings are unavailable')
      }
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST')
      requestError(res, 405, 'method-not-allowed', 'Use GET or POST')
      return
    }
    if (!sameOriginPost(req)) {
      requestError(res, 403, 'origin-rejected', 'The request must originate from this DSH Web application')
      return
    }
    let parsed
    try {
      parsed = await readJson(req)
    } catch (error) {
      requestError(res, error instanceof RangeError ? 413 : 400, 'invalid-request', publicMessage(error))
      return
    }
    try {
      if (isRecord(parsed) && parsed.action === 'refresh') {
        const studios = await this.bridge.list(true)
        responseJson(res, 200, { ok: true, value: await this.snapshot(studios) })
        return
      }
      if (isRecord(parsed) && parsed.action === 'activate') {
        const studioId = typeof parsed.studioId === 'string' ? parsed.studioId : ''
        if (studioId.length === 0) throw new TypeError('activate.studioId is required')
        const expectedRevision = Number(parsed.expectedRevision)
        const studios = await this.bridge.list()
        const match = studios.find((row) => row.id === studioId)
        if (match === undefined) {
          requestError(res, 400, 'studio-not-found', 'That Studio instance is not connected; refresh the list and try again')
          return
        }
        await this.ctx.settings.update(
          this.namespace,
          { activeStudioId: match.id, activeStudioLabel: match.name },
          Number.isSafeInteger(expectedRevision) ? expectedRevision : undefined,
        )
        responseJson(res, 200, { ok: true, value: await this.snapshot(studios) })
        return
      }
      if (isRecord(parsed) && parsed.action === 'clear') {
        const expectedRevision = Number(parsed.expectedRevision)
        await this.ctx.settings.update(
          this.namespace,
          { activeStudioId: '', activeStudioLabel: '' },
          Number.isSafeInteger(expectedRevision) ? expectedRevision : undefined,
        )
        responseJson(res, 200, { ok: true, value: await this.snapshot() })
        return
      }
      if (isRecord(parsed) && parsed.action === 'saveScriptSyncRoot') {
        const rawRoot = typeof parsed.scriptSyncRoot === 'string' ? parsed.scriptSyncRoot.trim() : ''
        if (rawRoot.length > 0 && !/^[a-zA-Z]:[\\/]/u.test(rawRoot) && !rawRoot.startsWith('\\\\')) {
          throw new TypeError('script sync root must be an absolute path (e.g. C:\\Users\\you\\Documents\\ROBLOX)')
        }
        const expectedRevision = Number(parsed.expectedRevision)
        await this.ctx.settings.update(
          this.namespace,
          { scriptSyncRoot: rawRoot.replace(/[\\/]+$/u, '') },
          Number.isSafeInteger(expectedRevision) ? expectedRevision : undefined,
        )
        responseJson(res, 200, { ok: true, value: await this.snapshot() })
        return
      }
      requestError(res, 400, 'invalid-request', `unsupported action: ${isRecord(parsed) ? String(parsed.action) : '?'}`)
    } catch (error) {
      if (isSettingsConflict(error)) {
        requestError(res, 409, 'settings-conflict', 'Settings changed elsewhere; reload and retry')
        return
      }
      this.ctx.logger.warn('dsh-roblox-studio Web action failed: %s', publicMessage(error))
      requestError(res, error instanceof TypeError ? 400 : 503, 'action-failed', publicMessage(error))
    }
  }
}

/**
 * Attach the Settings route whenever a webServer service is present.
 * @param ctx - plugin context owning route effects.
 * @param backend - Settings handler.
 */
export function installRobloxStudioWeb(ctx, backend) {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const dispose = webCtx.webServer.register({
        kind: 'exact',
        path: SETTINGS_ROUTE,
        handler: (req, res) => backend.handle(req, res),
      })
      return dispose
    }, 'dsh-roblox-studio: Settings route')
  })
}
