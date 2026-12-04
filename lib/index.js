/**
 * @dsh-external/dsh-roblox-studio — Roblox Studio MCP companion plugin.
 *
 * Complements the harness's `mcp-roblox-studio` entry (`@deepseek-ai/
 * dsh-mcp-client`) with a human surface: a Settings section that lists the
 * Studio instances currently connected to the Roblox Studio MCP server and
 * records which one is active. The selection is exposed to agents as dynamic
 * runtime context (`ctx.systemPrompt.context`), so every model step is told
 * which studio_id to target in `mcp__roblox__*` tool calls.
 *
 * Every Config field is `.volatile()`: the running plugin reads the same
 * references the Settings page writes, so activating an instance, saving the
 * local sync directory, or changing the MCP timeout takes effect without
 * restarting the plugin.
 * @module @dsh-external/dsh-roblox-studio
 */

import z from '@deepseek-ai/schemastery'
import { StudioBridge } from './studio-bridge.js'
import { installRobloxStudioWeb, RobloxStudioWebBackend, SETTINGS_ROUTE } from './web.js'
import { renderRuntimeContext } from './runtime-context.js'
import { ScriptSyncStatusCache } from './script-sync-status.js'

export const name = '@dsh-external/dsh-roblox-studio'

export const PLUGIN_VERSION = '0.5.0'

/** Profile entry id that owns this plugin's config form (also the Settings form namespace). */
export const ROBLOX_STUDIO_SETTINGS_NAMESPACE = 'roblox-studio'

export const Config = z.object({
  /** serverName of the matching mcp-client entry; used for tool-name hints. */
  serverName: z.string().default('roblox').volatile(),
  /** Explicit StudioMCP launcher (path to .cmd/.bat/.exe); empty = auto-detect. */
  launcherCommand: z.string().default('').volatile(),
  /** Active Studio instance id selected in the Settings UI; empty = none. */
  activeStudioId: z.string().default('').volatile(),
  /** Display name of the active Studio instance, captured at activation. */
  activeStudioLabel: z.string().default('').volatile(),
  /** Per-MCP-request timeout in milliseconds. */
  refreshTimeoutMs: z.number().default(20000).volatile(),
  /** Local directory holding the official Script Sync roots; empty = unknown. */
  scriptSyncRoot: z.string().default('').volatile(),
})

export const inject = ['settings', 'systemPrompt']

/** Current plain values; volatile references update in place after a form write. */
function currentValues(config) {
  return {
    serverName: String(config.serverName.get() ?? 'roblox'),
    launcherCommand: String(config.launcherCommand.get() ?? ''),
    activeStudioId: String(config.activeStudioId.get() ?? '').trim(),
    activeStudioLabel: String(config.activeStudioLabel.get() ?? '').trim(),
    refreshTimeoutMs: Number(config.refreshTimeoutMs.get() ?? 20000),
    scriptSyncRoot: String(config.scriptSyncRoot.get() ?? '').trim(),
  }
}

/** Plugin entry: register Settings, the web route, and the runtime context. */
export function apply(ctx, config = {}) {
  const values = () => currentValues(config)
  const bridge = new StudioBridge({
    launcherCommand: values().launcherCommand,
    timeoutMs: values().refreshTimeoutMs,
  })
  const scriptSync = new ScriptSyncStatusCache(bridge)

  // Volatile writes reach the running instance in place; mirror the ones the
  // bridge itself caches instead of restarting the plugin.
  const syncBridge = () => {
    const next = values()
    bridge.timeoutMs = next.refreshTimeoutMs
    bridge.setLauncher(next.launcherCommand)
  }
  const refreshScriptSync = () => {
    const id = values().activeStudioId
    if (id.length === 0) return
    void scriptSync.ensure(id).catch(() => {})
  }

  // The plugin ships its own page, so suppress the schema-derived form.
  ctx.effect(() => ctx.settings.configure({ auto: false }, ctx.fiber), 'dsh-roblox-studio: Settings page policy')

  ctx.on('settings/document-updated', (ns) => {
    if (ns !== ROBLOX_STUDIO_SETTINGS_NAMESPACE) return
    syncBridge()
    // A different active instance means the cached sync state describes the wrong place.
    if (values().activeStudioId !== String(scriptSync.get().studioId)) refreshScriptSync()
  })

  refreshScriptSync()
  // Keep the agent-visible sync state fresh even without Settings-page traffic.
  const syncTimer = setInterval(refreshScriptSync, 300000)

  const disposeContext = ctx.systemPrompt.context({
    name: 'roblox-studio-active-instance',
    order: 90,
    text: () => renderRuntimeContext(values(), bridge, scriptSync.get()),
  })

  const backend = new RobloxStudioWebBackend(ctx, ROBLOX_STUDIO_SETTINGS_NAMESPACE, bridge, PLUGIN_VERSION, scriptSync)
  installRobloxStudioWeb(ctx, backend)

  ctx.logger.info('dsh-roblox-studio %s ready (Settings route %s)', PLUGIN_VERSION, SETTINGS_ROUTE)

  ctx.effect(() => () => {
    clearInterval(syncTimer)
    disposeContext()
    bridge.dispose()
  }, 'dsh-roblox-studio: bridge lifecycle')
}
