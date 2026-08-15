/**
 * @dsh-external/dsh-roblox-studio — Roblox Studio MCP companion plugin.
 *
 * Complements the harness's `mcp-roblox-studio` entry (`@deepseek-ai/
 * dsh-mcp-client`) with a human surface: a Settings section that lists the
 * Studio instances currently connected to the Roblox Studio MCP server and
 * records which one is active. The selection is exposed to agents as dynamic
 * runtime context (`ctx.systemPrompt.context`), so every model step is told
 * which studio_id to target in `mcp__roblox__*` tool calls.
 * @module @dsh-external/dsh-roblox-studio
 */

import z from '@deepseek-ai/schemastery'
import { StudioBridge } from './studio-bridge.js'
import { installRobloxStudioWeb, RobloxStudioWebBackend, SETTINGS_ROUTE } from './web.js'

export const name = '@dsh-external/dsh-roblox-studio'

export const PLUGIN_VERSION = '0.3.0'

/** Settings namespace owned by this plugin. */
export const ROBLOX_STUDIO_SETTINGS_NAMESPACE = 'roblox-studio'

export const Config = z.object({
  /** serverName of the matching mcp-client entry; used for tool-name hints. */
  serverName: z.string().default('roblox'),
  /** Explicit StudioMCP launcher (path to .cmd/.bat/.exe); empty = auto-detect. */
  launcherCommand: z.string().default(''),
  /** Active Studio instance id selected in the Settings UI; empty = none. */
  activeStudioId: z.string().default(''),
  /** Display name of the active Studio instance, captured at activation. */
  activeStudioLabel: z.string().default(''),
  /** Per-MCP-request timeout in milliseconds. */
  refreshTimeoutMs: z.number().default(20000),
})

export const inject = ['settings', 'systemPrompt']

function renderRuntimeContext(value, bridge) {
  const activeId = String(value.activeStudioId ?? '').trim()
  if (activeId.length === 0) return ''
  const label = String(value.activeStudioLabel ?? '').trim()
  const serverName = String(value.serverName ?? 'roblox')
  const lines = [
    'Roblox Studio MCP: the user selected the active Roblox Studio instance in Settings → Roblox Studio.',
    `- Active studio_id: ${activeId}${label.length > 0 ? ` ("${label}")` : ''}`,
    `Use exactly this studio_id for every mcp__${serverName}__* tool call that requires studio_id, and do not target other connected Studio instances unless the user asks.`,
  ]
  const studios = bridge.snapshotStudios()
  if (studios.length > 0) {
    const others = studios.filter((row) => row.id !== activeId).map((row) => `${row.name} (${row.id})`)
    if (others.length > 0) {
      lines.push(`Other connected instances (do not target): ${others.join('; ')}.`)
    } else {
      lines.push('This is the only connected Studio instance.')
    }
    if (!studios.some((row) => row.id === activeId)) {
      lines.push(
        `WARNING: the selected studio_id is no longer connected — re-run mcp__${serverName}__list_roblox_studios, work on the correct instance, and tell the user their Roblox Studio selection is stale.`,
      )
    }
  }
  return lines.join('\n')
}

/** Plugin entry: register Settings, the web route, and the runtime context. */
export function apply(ctx, config = {}) {
  const settings = ctx.settings.register(ROBLOX_STUDIO_SETTINGS_NAMESPACE, Config, {
    base: config,
    applies: 'live',
  })
  const bridge = new StudioBridge({
    launcherCommand: String(settings.get().launcherCommand ?? ''),
    timeoutMs: Number(settings.get().refreshTimeoutMs ?? 20000),
  })
  settings.watch((next) => {
    // Launcher/timeout changes take effect on the next bridge reconnect.
    bridge.timeoutMs = Number(next.refreshTimeoutMs ?? bridge.timeoutMs)
  })

  const disposeContext = ctx.systemPrompt.context({
    name: 'roblox-studio-active-instance',
    order: 90,
    text: () => renderRuntimeContext(settings.get(), bridge),
  })

  const backend = new RobloxStudioWebBackend(ctx, ROBLOX_STUDIO_SETTINGS_NAMESPACE, bridge, PLUGIN_VERSION)
  installRobloxStudioWeb(ctx, backend)

  ctx.logger.info('dsh-roblox-studio %s ready (Settings route %s)', PLUGIN_VERSION, SETTINGS_ROUTE)

  return () => {
    disposeContext()
    bridge.dispose()
  }
}
