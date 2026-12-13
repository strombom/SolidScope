import { programPath } from './wsl';
import { registerSharing } from './sharing';
import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { watchFile, unwatchFile } from 'node:fs';
import { basename } from 'node:path';
import { executable, extract } from './cli';

const viewType = 'solidscope.preview';
const config = (kind: 'app' | 'cli') =>
  executable(kind, vscode.workspace.getConfiguration('solidscope').get<string>(kind + 'Path', ''));

function showError(error: unknown) {
  void vscode.window.showErrorMessage('SolidScope — ' + String(error));
}

async function openDesktop(uri: vscode.Uri) {
  try {
    const app = await config('app');
    const child = spawn(app, [await programPath(app, uri.fsPath)], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.once('error', showError);
    child.unref();
  } catch (error) {
    showError(error);
  }
}

class Preview implements vscode.Disposable {
  private watchers = new Map<string, () => void>();
  private timer?: NodeJS.Timeout;
  private running?: AbortController;
  private subscriptions: vscode.Disposable[] = [];
  private disposed = false;
  constructor(
    readonly uri: vscode.Uri,
    readonly panel: vscode.WebviewPanel,
    root: vscode.Uri,
  ) {
    const web = panel.webview;
    web.options = { enableScripts: true, localResourceRoots: [root] };
    this.watch([]);
    this.subscriptions.push(
      web.onDidReceiveMessage((message) => {
        if (message?.type === 'ready' || message?.type === 'refresh') this.refresh();
        if (message?.type === 'open') openDesktop(uri);
        if (message?.type === 'settings')
          void vscode.commands.executeCommand(
            'workbench.action.openSettings',
            '@ext:strombom.solidscope',
          );
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('solidscope.cliPath')) this.refresh();
      }),
    );
    const nonce = randomBytes(20).toString('hex');
    const resource = (name: string) => web.asWebviewUri(vscode.Uri.joinPath(root, name));
    web.html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${web.cspSource}; script-src 'nonce-${nonce}';">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="${resource('view.css')}"><title>SolidScope</title></head>
    <body><script nonce="${nonce}" src="${resource('view.js')}"></script></body></html>`;
  }
  private watch(links: string[]) {
    const paths = new Set([this.uri.fsPath, ...links]);
    for (const [path, stop] of this.watchers)
      if (!paths.has(path)) {
        stop();
        this.watchers.delete(path);
      }
    for (const path of paths)
      if (!this.watchers.has(path)) {
        const changed = () => {
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.refresh(), 220);
        };
        watchFile(path, { interval: 800, persistent: false }, changed);
        this.watchers.set(path, () => unwatchFile(path, changed));
      }
  }
  async refresh() {
    if (this.disposed) return;
    clearTimeout(this.timer);
    this.running?.abort();
    const controller = (this.running = new AbortController());
    const { signal } = controller;
    const post = (data: object) => {
      if (!signal.aborted) void this.panel.webview.postMessage(data);
    };
    post({ type: 'loading', file: basename(this.uri.fsPath) });
    try {
      const preview = await extract(await config('cli'), this.uri.fsPath, signal, (links) => {
        if (!signal.aborted) this.watch(links);
      });
      post({ type: 'model', ...preview });
    } catch (error) {
      post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }
  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    this.running?.abort();
    this.watchers.forEach((stop) => stop());
    this.subscriptions.forEach((s) => s.dispose());
  }
}

export function activate(context: vscode.ExtensionContext) {
  const editors = new Set<Preview>();
  const current = () => [...editors].find((e) => e.panel.active);
  registerSharing(context, current);
  const provider: vscode.CustomReadonlyEditorProvider = {
    openCustomDocument(uri) {
      if (uri.scheme !== 'file') throw new Error('SolidScope requires a local file.');
      return { uri, dispose() {} };
    },
    resolveCustomEditor(document, panel) {
      const editor = new Preview(document.uri, panel, vscode.Uri.joinPath(context.extensionUri, 'dist'));
      editors.add(editor);
      panel.onDidDispose(() => {
        editor.dispose();
        editors.delete(editor);
      });
    },
  };
  async function choose(resource?: vscode.Uri) {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    const uri =
      resource ??
      current()?.uri ??
      vscode.window.activeTextEditor?.document.uri ??
      (input instanceof vscode.TabInputText ? input.uri : undefined);
    if (uri?.scheme === 'file' && /\.sc(prt|asm)?$/i.test(uri.fsPath)) return uri;
    return (
      await vscode.window.showOpenDialog({
        canSelectMany: false,
        filters: { SolidCraft: ['sc', 'scprt', 'scasm'] },
      })
    )?.[0];
  }
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(viewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('solidscope.preview', async (resource) => {
      const uri = await choose(resource);
      if (uri) await vscode.commands.executeCommand('vscode.openWith', uri, viewType);
    }),
    vscode.commands.registerCommand('solidscope.open', async (resource) => {
      const uri = await choose(resource);
      if (uri) openDesktop(uri);
    }),
    vscode.commands.registerCommand('solidscope.refresh', () => current()?.refresh()),
    { dispose: () => editors.forEach((e) => e.dispose()) },
  );
}
