import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import type { Action, listen } from './mcp';

type Preview = { uri: vscode.Uri; panel: vscode.WebviewPanel };
type Connection = Awaited<ReturnType<typeof listen>>;

export function registerSharing(context: vscode.ExtensionContext, current: () => Preview | undefined) {
  const events = new vscode.EventEmitter<void>();
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.command = 'solidscope.mcp.stop';
  let active: { connection: Connection; preview: Preview; listeners: vscode.Disposable[] } | undefined;
  let generation = 0;
  let starting = false;
  const pending = new Map<string, (error?: string, result?: unknown) => void>();

  function stop() {
    generation++;
    const shared = active;
    active = undefined;
    shared?.connection.dispose();
    shared?.listeners.forEach((listener) => listener.dispose());
    for (const finish of pending.values()) finish('Sharing stopped.');
    status.hide();
    events.fire();
  }
  async function send(preview: Preview, action: Action) {
    if (preview !== active?.preview || !preview.panel.visible)
      throw new Error('Bring the shared SolidScope tab into view first.');
    const web = preview.panel.webview;
    return new Promise<unknown>((resolve, reject) => {
      const id = randomUUID();
      const timeout = setTimeout(() => finish('Preview did not respond.'), 10000);
      function finish(error?: string, result?: unknown) {
        clearTimeout(timeout);
        pending.delete(id);
        if (error) reject(new Error(error));
        else resolve(result);
      }
      pending.set(id, finish);
      web.postMessage({ type: 'agent', action, id }).then(
        (ok) => {
          if (!ok) finish('Preview closed.');
        },
        () => finish('Preview unavailable.'),
      );
    });
  }
  async function start() {
    const preview = current();
    if (!preview)
      return void vscode.window.showWarningMessage('Open and focus a SolidScope preview first.');
    if (starting) return;
    if (active)
      return void vscode.window.showInformationMessage(
        'MCP is sharing ' +
          basename(active.preview.uri.fsPath) +
          '. Stop MCP before sharing another preview.',
      );
    const file = basename(preview.uri.fsPath);
    starting = true;
    const token = ++generation;
    try {
      const confirmed = await vscode.window.showInformationMessage(
        'Share ' + file + ' with MCP clients?',
        {
          modal: true,
          detail:
            'Connected agents can read geometry, measurements and canvas images and change the visible preview. Your agent may send tool results to its model provider. Sharing ends when this tab closes or you stop MCP.',
        },
        'Start MCP',
      );
      if (!confirmed || token !== generation || !preview.panel.visible) return;
      // Separate bundle keeps the MCP SDK out of normal preview startup.
      const server: typeof import('./mcp') = require('./mcp.js');
      const connection = await server.listen(
        (action) => send(preview, action),
        context.extension.packageJSON.version,
      );
      if (token !== generation || !preview.panel.visible) {
        connection.dispose();
        return;
      }
      active = {
        connection,
        preview,
        listeners: [
          preview.panel.onDidDispose(stop),
          preview.panel.webview.onDidReceiveMessage((message) => {
            if (message?.type === 'agentResult')
              pending.get(message.id)?.(message.error, message.result);
          }),
        ],
      };
      status.text = '$(plug) SolidScope MCP';
      status.tooltip = 'Sharing ' + file + ' · Click to stop MCP';
      status.show();
      events.fire();
      void vscode.window
        .showInformationMessage(
          'SolidScope MCP started for ' + file + '.',
          'Copy connection',
          'Stop MCP',
        )
        .then((choice) => {
          if (active?.connection !== connection) return;
          if (choice === 'Copy connection') void copy();
          if (choice === 'Stop MCP') stop();
        });
    } catch (error) {
      void vscode.window.showErrorMessage('Could not start SolidScope MCP. ' + String(error));
    } finally {
      starting = false;
    }
  }
  async function copy() {
    if (!active)
      return void vscode.window.showInformationMessage('Start MCP for a SolidScope preview first.');
    const { url, headers } = active.connection;
    await vscode.env.clipboard.writeText(JSON.stringify({ type: 'http', url, headers }, null, 2));
    void vscode.window.showInformationMessage(
      'Copied the local MCP URL and secret token. Keep them private and out of source control.',
    );
  }
  context.subscriptions.push(
    { dispose: stop },
    events,
    status,
    vscode.commands.registerCommand('solidscope.mcp.start', start),
    vscode.commands.registerCommand('solidscope.mcp.stop', stop),
    vscode.commands.registerCommand('solidscope.mcp.copy', copy),
  );
  if (vscode.lm?.registerMcpServerDefinitionProvider) {
    context.subscriptions.push(
      vscode.lm.registerMcpServerDefinitionProvider('solidscope.mcp', {
        onDidChangeMcpServerDefinitions: events.event,
        provideMcpServerDefinitions() {
          if (!active) return [];
          const { url, headers } = active.connection;
          return [
            new vscode.McpHttpServerDefinition(
              'SolidScope',
              vscode.Uri.parse(url),
              headers,
              context.extension.packageJSON.version,
            ),
          ];
        },
      }),
    );
  }
}
