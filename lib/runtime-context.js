/**
 * Agent-visible runtime-context paragraph for the active Studio selection.
 *
 * Kept free of harness imports so it can be rendered (and tested) without a
 * running DSH host; `lib/index.js` supplies live values from the plugin's
 * volatile Config references.
 * @module dsh-roblox-studio/runtime-context
 */

import { renderScriptSyncContext } from './script-sync-status.js'

/**
 * @param {{ serverName: string, activeStudioId: string, activeStudioLabel: string, scriptSyncRoot: string }} value
 *   current plain settings values.
 * @param {import('./studio-bridge.js').StudioBridge} bridge - bridge owning the cached studio list.
 * @param {{ studioId: string, roots: unknown[], errored: unknown[], error?: string }} scriptSyncEntry
 *   cached official Script Sync state for the active instance.
 * @returns the runtime-context text, or '' when no instance is active.
 */
export function renderRuntimeContext(value, bridge, scriptSyncEntry) {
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
  const syncContext = renderScriptSyncContext(scriptSyncEntry, value.scriptSyncRoot)
  if (syncContext.length > 0) lines.push('', syncContext)
  return lines.join('\n')
}
