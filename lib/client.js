window.__ModuleLoader__.load({ id: "@dsh-external/dsh-roblox-studio", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
"use strict";
/**
 * dsh-roblox-studio browser plugin: the Settings → Roblox Studio section.
 * Lists the Studio instances connected to the Roblox Studio MCP server and
 * records which one is active; the host turns the selection into agent-visible
 * runtime context.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.inject = void 0;
exports.RobloxStudioController = RobloxStudioController;
exports.apply = apply;

const react_1 = require("react");
const h = react_1.createElement;

const NS = 'roblox-studio';
const SETTINGS_ROUTE = '/_dsh/roblox-studio/settings';

const en = {
  nav: 'Roblox Studio',
  settingsTitle: 'Roblox Studio',
  intro: 'List the Roblox Studio instances currently connected through the Roblox Studio MCP server, and choose which one the agent should target.',
  notice: 'Requires Roblox Studio to be open with the official MCP plugin enabled. This page enumerates instances over its own MCP connection and never touches the agent tool connection.',
  instances: 'Connected Studio instances',
  refresh: 'Refresh',
  refreshing: 'Refreshing…',
  noStudios: 'No connected Studio instances found. Open Roblox Studio, make sure the MCP plugin is enabled, then refresh.',
  activate: 'Activate',
  activating: 'Activating…',
  active: 'Active',
  inUse: 'In use',
  activeSection: 'Active instance',
  noActive: 'No active instance selected. The agent will pick one on its own from list_roblox_studios.',
  stillConnected: 'Connected',
  staleConnection: 'Disconnected',
  clear: 'Clear selection',
  clearing: 'Clearing…',
  saved: 'The active Studio selection was updated.',
  readOnly: 'The active Settings provider is read-only.',
  retry: 'Retry',
  reload: 'Reload',
  loading: 'Loading…',
  pluginVersion: 'Plugin',
  mcpState: 'MCP bridge',
  conflict: 'Settings changed elsewhere; reloading.',
  staleHint: 'The selected instance is not in the current connection list; the agent will be warned.',
  bridgeHint: 'The MCP bridge could not reach the Roblox Studio MCP server. Verify Roblox Studio is running with the MCP plugin enabled, or set launcherCommand.',
  autoNote: 'Agent tool calls keep requiring studio_id; when an instance is active here, the agent is told to use exactly that one.',
  officialSyncTitle: 'Script Sync (official)',
  officialSyncIntro: 'For editing scripts on disk with real-time two-way sync, use Roblox Studio\'s built-in Script Sync: in the Explorer, right-click a service or folder → "Sync to…" and pick a local directory. Studio keeps that folder in sync automatically (edits on disk flow back into Studio); it resumes on place reopen. There is no MCP API to drive it, so it is set up from Studio itself.',
  syncNeedsActive: 'Activate a Studio instance above to see its Script Sync status.',
  syncNoRoots: 'No Script Sync roots on the active instance. In Studio\'s Explorer, right-click a service or folder → "Sync to…" to start syncing it to disk.',
  syncRootsTitle: 'Synced roots',
  syncErroredTitle: 'Errored',
  syncStatusError: 'Script Sync status query failed',
  syncCheckedAt: 'Checked',
  syncLocalDir: 'Local sync directory',
  syncLocalDirHint: 'Where the synced folders live on disk. With it set, the agent is told to edit the local Rojo-style files directly for synced scripts — Studio applies them in real time.',
  saveSyncRoot: 'Save',
  saving: 'Saving…',
  syncRootSaved: 'Local sync directory saved.',
};

const zh = {
  nav: 'Roblox Studio',
  settingsTitle: 'Roblox Studio',
  intro: '列出当前通过 Roblox Studio MCP 连接的 Studio 实例，并指定 Agent 应当操作哪个实例。',
  notice: '需要 Roblox Studio 已打开并启用官方 MCP 插件。本页面通过独立的 MCP 连接枚举实例，不会影响 Agent 的工具连接。',
  instances: '已连接的 Studio 实例',
  refresh: '刷新列表',
  refreshing: '刷新中…',
  noStudios: '没有发现已连接的 Studio 实例。请打开 Roblox Studio 并确认 MCP 插件已启用，然后刷新。',
  activate: '激活',
  activating: '激活中…',
  active: '使用中',
  inUse: '当前使用',
  activeSection: '激活的实例',
  noActive: '尚未选择激活实例；Agent 会通过 list_roblox_studios 自行选择。',
  stillConnected: '已连接',
  staleConnection: '已断开',
  clear: '取消激活',
  clearing: '清除中…',
  saved: '激活的 Studio 实例已更新。',
  readOnly: '当前 Settings 提供方为只读。',
  retry: '重试',
  reload: '重新加载',
  loading: '加载中…',
  pluginVersion: '插件',
  mcpState: 'MCP 桥',
  conflict: '设置已在外部变更，正在重新加载。',
  staleHint: '所选实例不在当前连接列表中；Agent 会收到告警。',
  bridgeHint: 'MCP 桥无法连接 Roblox Studio MCP 服务。请确认 Roblox Studio 已运行且 MCP 插件已启用，或在配置中指定 launcherCommand。',
  autoNote: 'Agent 工具调用仍需要 studio_id 参数；此处激活实例后，Agent 会被明确告知始终使用该实例。',
  officialSyncTitle: '脚本同步（官方功能）',
  officialSyncIntro: '要在磁盘上编辑脚本并实时双向同步，请使用 Roblox Studio 自带的脚本同步：在资源管理器中右键某个服务或文件夹 → “Sync to…”（同步到…）并选择本地目录。Studio 会自动保持该目录与工程双向同步（磁盘上的修改会实时回写到 Studio），重新打开工程时也会自动恢复。该功能没有 MCP 接口，只能在 Studio 里设置。',
  syncNeedsActive: '请先在上方激活一个 Studio 实例，才能查看它的脚本同步状态。',
  syncNoRoots: '激活实例上还没有脚本同步根。在 Studio 资源管理器中右键服务或文件夹 → “Sync to…” 即可开始同步到磁盘。',
  syncRootsTitle: '已同步根',
  syncErroredTitle: '出错',
  syncStatusError: '脚本同步状态查询失败',
  syncCheckedAt: '检查时间',
  syncLocalDir: '本地同步目录',
  syncLocalDirHint: '同步文件夹在磁盘上的位置。设置后 Agent 会被明确告知：同步范围内的脚本优先直接编辑本地 Rojo 风格文件，Studio 会实时接收变更。',
  saveSyncRoot: '保存',
  saving: '保存中…',
  syncRootSaved: '本地同步目录已保存。',
};

async function apiRequest(init) {
  const response = await fetch(SETTINGS_ROUTE, Object.assign({ credentials: 'same-origin' }, init))
  const body = await response.json()
  if (!response.ok || !body.ok) {
    throw new Error((body && body.error && body.error.message) || `Roblox Studio request failed with HTTP ${response.status}`)
  }
  return body.value
}

function post(body) {
  return apiRequest({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const controllerState = { status: 'idle', snapshot: undefined, action: undefined, message: undefined, error: undefined }

/** External store shared by the Settings section and pushed invalidations. */
function RobloxStudioController() {
  this.state = controllerState
  this.listeners = new Set()
  this.generation = 0
}

const proto = {
  subscribe(listener) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  },
  snapshot() {
    return this.state
  },
  set(next) {
    this.state = next
    for (const listener of this.listeners) listener()
  },
  async load() {
    const generation = ++this.generation
    this.set({ status: 'loading', snapshot: this.state.snapshot, action: this.state.action, message: undefined, error: undefined })
    try {
      const snapshot = await apiRequest()
      if (generation !== this.generation) return
      this.set({ status: 'ready', snapshot, action: undefined, message: undefined, error: undefined })
    } catch (error) {
      if (generation !== this.generation) return
      this.set({ status: 'error', snapshot: this.state.snapshot, action: undefined, message: undefined, error: String(error.message || error) })
    }
  },
  refreshIfLoaded() {
    if (this.state.status === 'idle' || this.state.status === 'loading') return
    void this.load()
  },
  async run(action, request, message = 'saved') {
    const generation = ++this.generation
    this.set({ status: 'ready', snapshot: this.state.snapshot, action, message: undefined, error: undefined })
    try {
      const snapshot = await post(request)
      if (generation !== this.generation) return false
      this.set({ status: 'ready', snapshot, action: undefined, message, error: undefined })
      return true
    } catch (error) {
      if (generation !== this.generation) return false
      const message = String(error.message || error)
      this.set({ status: 'ready', snapshot: this.state.snapshot, action: undefined, message: undefined, error: message })
      if (/changed elsewhere|conflict/iu.test(message)) void this.load()
      return false
    }
  },
  refresh() { return this.run('refresh', { action: 'refresh' }) },
  activate(studioId, expectedRevision) { return this.run('activate', { action: 'activate', studioId, expectedRevision }) },
  clear(expectedRevision) { return this.run('clear', { action: 'clear', expectedRevision }) },
  saveScriptSyncRoot(scriptSyncRoot, expectedRevision) {
    return this.run('saveScriptSyncRoot', { action: 'saveScriptSyncRoot', scriptSyncRoot, expectedRevision }, 'syncRootSaved')
  },
}
for (const key of Object.keys(proto)) RobloxStudioController.prototype[key] = proto[key]

function StudioRow({ studio, isActive, busy, t, onActivate }) {
  return h('li', { className: 'drs-studio', 'data-active': isActive || undefined },
    h('div', { className: 'drs-studio-main' },
      h('strong', null, studio.name),
      h('code', null, studio.id),
      isActive ? h('span', { className: 'drs-badge ok' }, t('active')) : null,
    ),
    h('button', {
      type: 'button',
      className: isActive ? 'drs-btn' : 'drs-btn primary',
      disabled: busy || isActive,
      onClick: onActivate,
    }, isActive ? t('inUse') : t('activate')),
  )
}

function Loaded({ controller, t }) {
  const state = react_1.useSyncExternalStore(controller.subscribe.bind(controller), controller.snapshot.bind(controller), controller.snapshot.bind(controller))
  const snapshot = state.snapshot
  react_1.useEffect(() => { if (state.status === 'idle') void controller.load() }, [controller, state.status])

  const settingsValue = snapshot === undefined ? undefined : snapshot.settings.value
  const [syncRootDraft, setSyncRootDraft] = react_1.useState(undefined)
  react_1.useEffect(() => {
    if (settingsValue !== undefined) setSyncRootDraft(String(settingsValue.scriptSyncRoot ?? ''))
  }, [settingsValue])

  if (state.status === 'idle' || (state.status === 'loading' && snapshot === undefined)) {
    return h('div', { className: 'drs-settings' }, h('div', { className: 'drs-loading' }, t('loading')))
  }
  if (snapshot === undefined) {
    return h('div', { className: 'drs-settings' },
      h('div', { className: 'drs-alert error' }, state.error || t('loading')),
      h('button', { type: 'button', className: 'drs-btn', onClick: () => { void controller.load() } }, t('retry')),
    )
  }

  const busy = state.action !== undefined
  const revision = snapshot.settings.revision
  const active = snapshot.active
  const bridgeState = snapshot.bridge.state
  const scriptSync = snapshot.scriptSync
  const fmtTime = (ms) => new Date(ms).toLocaleTimeString()

  const bridgeBadge = bridgeState === 'ready' ? 'ok' : bridgeState === 'error' ? 'error' : 'warn'
  const bridgeLabel = bridgeState === 'ready' ? t('stillConnected')
    : bridgeState === 'connecting' ? t('loading')
      : bridgeState === 'error' ? 'error' : 'idle'

  return h('div', { className: 'drs-settings' },
    h('header', { className: 'drs-settings-header' },
      h('div', null,
        h('span', { className: 'drs-kicker' }, 'DSH native plugin'),
        h('h2', null, t('settingsTitle')),
        h('p', null, t('intro')),
      ),
      h('div', { className: 'drs-release' },
        h('span', null, t('pluginVersion'), ' ', h('strong', null, snapshot.pluginVersion)),
        h('span', null, t('mcpState'), ' ', h('strong', { className: `drs-text-${bridgeBadge}` }, bridgeLabel)),
      ),
    ),
    h('div', { className: 'drs-alert notice' }, t('notice')),
    snapshot.writable ? null : h('div', { className: 'drs-alert warning' }, t('readOnly')),
    state.error === undefined ? null : h('div', { className: 'drs-alert error' }, state.error),
    state.message === 'saved' ? h('div', { className: 'drs-alert success' }, t('saved')) : null,
    state.message === 'syncRootSaved' ? h('div', { className: 'drs-alert success' }, t('syncRootSaved')) : null,

    h('section', { className: 'drs-panel' },
      h('div', { className: 'drs-panel-title' },
        h('h3', null, t('instances')),
        h('div', { className: 'drs-actions' },
          h('button', {
            type: 'button',
            className: 'drs-btn',
            disabled: busy,
            onClick: () => { void controller.refresh() },
          }, state.action === 'refresh' ? t('refreshing') : t('refresh')),
        ),
      ),
      snapshot.bridge.state === 'error'
        ? h('div', { className: 'drs-alert error' }, h('strong', null, t('mcpState')), h('span', null, snapshot.bridge.error || ''), h('span', null, t('bridgeHint')))
        : null,
      snapshot.studios.length === 0
        ? h('p', { className: 'drs-muted' }, t('noStudios'))
        : h('ul', { className: 'drs-studio-list' },
          snapshot.studios.map((studio) => h(StudioRow, {
            key: studio.id,
            studio,
            isActive: studio.id === active.studioId,
            busy,
            t,
            onActivate: () => { void controller.activate(studio.id, revision) },
          })),
        ),
      h('p', { className: 'drs-muted' }, t('autoNote')),
    ),

    h('section', { className: 'drs-panel' },
      h('div', { className: 'drs-panel-title' }, h('h3', null, t('activeSection'))),
      active.studioId.length === 0
        ? h('p', { className: 'drs-muted' }, t('noActive'))
        : h('div', { className: 'drs-active-row' },
          h('div', { className: 'drs-studio-main' },
            h('strong', null, active.label || active.studioId),
            h('code', null, active.studioId),
            active.stillConnected === false
              ? h('span', { className: 'drs-badge error' }, t('staleConnection'))
              : active.stillConnected === true
                ? h('span', { className: 'drs-badge ok' }, t('stillConnected'))
                : null,
          ),
          h('button', {
            type: 'button',
            className: 'drs-btn',
            disabled: busy || !snapshot.writable,
            onClick: () => { void controller.clear(revision) },
          }, state.action === 'clear' ? t('clearing') : t('clear')),
        ),
      active.stillConnected === false ? h('p', { className: 'drs-muted' }, t('staleHint')) : null,
    ),

    h('section', { className: 'drs-panel' },
      h('div', { className: 'drs-panel-title' }, h('h3', null, t('officialSyncTitle'))),
      h('p', { className: 'drs-muted' }, t('officialSyncIntro')),
      active.studioId.length === 0
        ? h('p', { className: 'drs-muted' }, t('syncNeedsActive'))
        : scriptSync === undefined || scriptSync === null
          ? null
          : h('div', { className: 'drs-sync-status' },
            scriptSync.error !== undefined
              ? h('div', { className: 'drs-alert error' }, h('strong', null, t('syncStatusError')), h('span', null, scriptSync.error))
              : null,
            scriptSync.roots.length === 0 && scriptSync.error === undefined
              ? h('p', { className: 'drs-muted' }, t('syncNoRoots'))
              : null,
            scriptSync.roots.length > 0
              ? h('div', { className: 'drs-sync-group' },
                h('strong', { className: 'drs-sync-group-title' }, t('syncRootsTitle')),
                h('ul', { className: 'drs-sync-list' },
                  scriptSync.roots.map((row) => h('li', { key: row.path }, h('code', null, row.path), h('span', { className: 'drs-badge ok' }, 'root'))),
                ),
              )
              : null,
            scriptSync.errored.length > 0
              ? h('div', { className: 'drs-sync-group' },
                h('strong', { className: 'drs-sync-group-title drs-text-error' }, t('syncErroredTitle')),
                h('ul', { className: 'drs-sync-list' },
                  scriptSync.errored.map((row) => h('li', { key: row.path }, h('code', null, row.path), h('span', { className: 'drs-badge error' }, row.status))),
                ),
              )
              : null,
            typeof scriptSync.at === 'number' && scriptSync.at > 0
              ? h('small', { className: 'drs-muted' }, `${t('syncCheckedAt')}: ${fmtTime(scriptSync.at)}`)
              : null,
          ),
      active.studioId.length === 0 ? null : h('div', { className: 'drs-sync-dir' },
        h('label', { className: 'drs-field' },
          h('span', null, t('syncLocalDir')),
          h('input', {
            className: 'drs-input',
            placeholder: 'C:\\Users\\you\\Documents\\ROBLOX',
            value: syncRootDraft ?? '',
            disabled: !snapshot.writable,
            onChange: (event) => { setSyncRootDraft(event.target.value) },
          }),
          h('small', null, t('syncLocalDirHint')),
        ),
        h('button', {
          type: 'button',
          className: 'drs-btn',
          disabled: busy || !snapshot.writable,
          onClick: () => { void controller.saveScriptSyncRoot(String(syncRootDraft ?? '').trim(), revision) },
        }, state.action === 'saveScriptSyncRoot' ? t('saving') : t('saveSyncRoot')),
      ),
    ),
  )
}

/** Settings section component; owner props (`close`) come from the shell. */
function RobloxStudioSection(props) {
  const { controller, t } = props
  if (controller === undefined || t === undefined) return null
  return h(Loaded, { controller, t })
}

const CSS = `
.drs-settings{display:grid;gap:14px;max-width:900px;padding:8px 2px 32px;color:var(--dsw-alias-label-primary)}
.drs-settings-header{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;padding:8px 2px}
.drs-settings-header h2{font-size:25px;letter-spacing:-.025em;margin:3px 0 6px;color:var(--dsw-alias-label-primary)}
.drs-settings-header p{max-width:620px;margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.55}
.drs-kicker{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:var(--dsw-alias-state-business-primary);font-weight:700}
.drs-release{display:grid;gap:4px;min-width:170px;padding:9px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);font-size:10px;color:var(--dsw-alias-label-secondary)}
.drs-release span{display:flex;justify-content:space-between;gap:12px}
.drs-release strong{color:var(--dsw-alias-label-primary)}
.drs-text-ok{color:var(--dsw-alias-state-success-primary)}.drs-text-warn{color:var(--dsw-alias-state-warn-label)}.drs-text-error{color:var(--dsw-alias-state-error-primary)}
.drs-alert{padding:10px 12px;border-radius:10px;font-size:12px;line-height:1.5;display:grid;gap:3px}
.drs-alert.notice{background:var(--dsw-alias-state-business-tertiary);color:var(--dsw-alias-state-business-primary)}
.drs-alert.warning{background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-label)}
.drs-alert.error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);color:var(--dsw-alias-state-error-primary)}
.drs-alert.success{background:var(--dsw-alias-state-success-tertiary);color:var(--dsw-alias-state-success-primary)}
.drs-panel{display:grid;gap:12px;padding:15px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.drs-panel-title{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.drs-panel-title h3{font-size:14px;margin:0;color:var(--dsw-alias-label-primary)}
.drs-actions{display:flex;gap:7px;flex-wrap:wrap}
.drs-btn{display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-button-elevated-fill);color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;cursor:pointer}
.drs-btn:hover:not(:disabled){border-color:var(--dsw-alias-state-business-primary)}
.drs-btn:disabled{opacity:.55;cursor:default}
.drs-btn.primary{background:var(--dsw-alias-button-info-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
.drs-btn.primary:hover:not(:disabled){background:var(--dsw-alias-button-info-hover)}
.drs-studio-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.drs-studio,.drs-active-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.drs-studio[data-active]{border-color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,var(--dsw-alias-bg-layer-2))}
.drs-studio-main{display:grid;gap:3px;min-width:0}
.drs-studio-main strong{font-size:13px;color:var(--dsw-alias-label-primary)}
.drs-studio-main code{font-size:11px;color:var(--dsw-alias-state-business-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.drs-badge{font-size:10px;padding:3px 7px;border-radius:999px;font-weight:650;justify-self:start;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.drs-badge.ok{background:var(--dsw-alias-state-success-tertiary);color:var(--dsw-alias-state-success-primary)}
.drs-badge.warn{background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-label)}
.drs-badge.error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary)}
.drs-sync-status{display:grid;gap:10px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.drs-sync-group{display:grid;gap:5px}
.drs-sync-group-title{font-size:11px;text-transform:uppercase;letter-spacing:.06em}
.drs-sync-list{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.drs-sync-list li{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-primary)}
.drs-sync-list li code{font-size:11px;color:var(--dsw-alias-state-business-primary);word-break:break-all}
.drs-sync-list li .drs-badge{justify-self:auto}
.drs-sync-dir{display:grid;gap:8px;grid-template-columns:1fr auto;align-items:start}
.drs-field{display:grid;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.drs-field span{font-weight:600;color:var(--dsw-alias-label-primary)}
.drs-input{height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;font-family:var(--ds-font-family-code,monospace)}
.drs-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.drs-input:disabled{opacity:.55}
.drs-field small{font-size:10px;color:var(--dsw-alias-label-secondary);word-break:break-all}
.drs-sync-dir .drs-btn{margin-top:22px}
.drs-muted{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.drs-loading{padding:24px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);font-size:12px;color:var(--dsw-alias-label-secondary)}
@media(max-width:720px){.drs-settings-header{display:grid}.drs-release{width:auto}.drs-studio,.drs-active-row{align-items:flex-start;flex-direction:column}.drs-sync-dir{grid-template-columns:1fr}.drs-sync-dir .drs-btn{margin-top:0;justify-self:start}}
`

function installStyles() {
  const id = '@dsh-external/dsh-roblox-studio/client'
  const existing = document.querySelector(`style[data-plugin-css="${id}"]`)
  if (existing !== null) return () => {}
  const style = document.createElement('style')
  style.dataset.plugin = '@dsh-external/dsh-roblox-studio'
  style.dataset.pluginCss = id
  style.textContent = CSS
  document.head.appendChild(style)
  return () => { style.remove() }
}

/** Required client services. */
exports.inject = ['slots', 'locale', 'remote']

/** Register the Roblox Studio Settings section. */
function apply(ctx) {
  ctx.effect(installStyles, 'dsh-roblox-studio: styles')
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-roblox-studio: locale')
  const t = ctx.locale.bind(NS)
  const controller = new RobloxStudioController()
  ctx.effect(() => {
    const disposers = [
      ctx.remote.$on('settings/document-updated', (namespace) => {
        if (namespace === NS) controller.refreshIfLoaded()
      }),
      ctx.on('connection/reset', () => { controller.refreshIfLoaded() }),
    ]
    return () => { for (const dispose of disposers) dispose() }
  }, 'dsh-roblox-studio: Settings invalidations')
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'roblox-studio',
    order: 35,
    label: () => t('nav'),
    inject: () => ({ controller, t }),
  }, RobloxStudioSection))
}

return module.exports; } });
