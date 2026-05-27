import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"]);
const LABEL_EXTENSIONS = [".txt", ".prompt"];

type ImageRecord = {
  id: string;
  name: string;
  absPath: string;
  webviewSrc: string;
  labelPath?: string;
  labelText?: string;
  pairInputPath?: string;
};

type DeleteResult = {
  deleted: string[];
  failed: Array<{ path: string; message: string }>;
  manifestUpdated: boolean;
};

export function activate(context: vscode.ExtensionContext) {
  const openFolder = vscode.commands.registerCommand("imageManager.openFolder", async () => {
    const selected = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: "Open Image Folder"
    });
    if (!selected?.length) {
      return;
    }
    await openManagerPanel(context, selected[0]);
  });

  const openFromExplorer = vscode.commands.registerCommand(
    "imageManager.openFromExplorer",
    async (resource?: vscode.Uri) => {
      if (!resource) {
        vscode.window.showWarningMessage("No folder or image selected.");
        return;
      }
      let folderUri = resource;
      const stat = await vscode.workspace.fs.stat(resource);
      if (stat.type !== vscode.FileType.Directory) {
        folderUri = vscode.Uri.file(path.dirname(resource.fsPath));
      }
      await openManagerPanel(context, folderUri, resource);
    }
  );

  context.subscriptions.push(openFolder, openFromExplorer);
}

export function deactivate() {}

async function openManagerPanel(
  context: vscode.ExtensionContext,
  folderUri: vscode.Uri,
  focusUri?: vscode.Uri
) {
  const panel = vscode.window.createWebviewPanel(
    "imageManager.viewer",
    `Image Manager: ${path.basename(folderUri.fsPath)}`,
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [folderUri, vscode.Uri.file(context.extensionPath)]
    }
  );

  const imageRecords = await loadImageRecords(panel.webview, folderUri);
  const initialFocusPath = resolveInitialFocusPath(folderUri, focusUri, imageRecords);

  panel.webview.html = getWebviewHtml(panel.webview, context.extensionUri);

  panel.webview.onDidReceiveMessage(
    async (message) => {
      switch (message.type) {
        case "ready":
          void panel.webview.postMessage({
            type: "dataset",
            items: imageRecords,
            folderName: path.basename(folderUri.fsPath),
            focusPath: initialFocusPath
          });
          break;
        case "delete-item": {
          const record = imageRecords.find((item) => item.id === message.id);
          if (!record) {
            return;
          }
          const result = await deleteImageRecord(record);
          if (result.failed.length) {
            void vscode.window.showErrorMessage(`Delete failed: ${result.failed[0].message}`);
          } else {
            removeRecordFromArray(imageRecords, record.id);
            void panel.webview.postMessage({ type: "deleted", id: record.id, deletedPaths: result.deleted });
          }
          break;
        }
        case "copy-label":
          await vscode.env.clipboard.writeText(String(message.text ?? ""));
          void vscode.window.showInformationMessage("Label copied to clipboard.");
          break;
        case "translate-label": {
          const sourceText = String(message.text ?? "");
          const translated = await translateToChinese(sourceText);
          void panel.webview.postMessage({
            type: "translated-label",
            id: message.id,
            translated
          });
          break;
        }
        case "open-file":
          if (typeof message.path === "string") {
            void vscode.commands.executeCommand("vscode.open", vscode.Uri.file(message.path));
          }
          break;
        default:
          break;
      }
    },
    undefined,
    context.subscriptions
  );
}

function removeRecordFromArray(records: ImageRecord[], id: string) {
  const index = records.findIndex((item) => item.id === id);
  if (index >= 0) {
    records.splice(index, 1);
  }
}

function resolveInitialFocusPath(folderUri: vscode.Uri, focusUri: vscode.Uri | undefined, items: ImageRecord[]) {
  if (!focusUri) {
    return items[0]?.absPath;
  }
  const statPath = focusUri.fsPath;
  const isImage = IMAGE_EXTENSIONS.has(path.extname(statPath).toLowerCase());
  if (isImage && items.some((item) => item.absPath === statPath)) {
    return statPath;
  }
  return items[0]?.absPath;
}

async function loadImageRecords(webview: vscode.Webview, folderUri: vscode.Uri): Promise<ImageRecord[]> {
  const recursive = vscode.workspace.getConfiguration("imageManager").get<boolean>("recursive", false);
  const imageFiles = await collectImages(folderUri.fsPath, recursive);
  const records: ImageRecord[] = [];

  for (const absPath of imageFiles) {
    const labelInfo = await findLabel(absPath);
    records.push({
      id: absPath,
      name: path.basename(absPath),
      absPath,
      webviewSrc: webview.asWebviewUri(vscode.Uri.file(absPath)).toString(),
      labelPath: labelInfo?.path,
      labelText: labelInfo?.text,
      pairInputPath: inferPairInputPath(absPath)
    });
  }

  return records.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

async function collectImages(folderPath: string, recursive: boolean): Promise<string[]> {
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  const results: string[] = [];

  for (const entry of entries) {
    const abs = path.join(folderPath, entry.name);
    if (entry.isDirectory()) {
      if (recursive) {
        results.push(...(await collectImages(abs, recursive)));
      }
      continue;
    }
    if (IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      results.push(abs);
    }
  }
  return results;
}

async function findLabel(imagePath: string): Promise<{ path: string; text: string } | undefined> {
  const dir = path.dirname(imagePath);
  const stem = path.basename(imagePath, path.extname(imagePath));
  for (const ext of LABEL_EXTENSIONS) {
    const candidate = path.join(dir, `${stem}${ext}`);
    try {
      const text = await fs.readFile(candidate, "utf8");
      return { path: candidate, text };
    } catch {
      continue;
    }
  }
  return undefined;
}

function inferPairInputPath(imagePath: string): string | undefined {
  const dir = path.dirname(imagePath);
  if (path.basename(dir) !== "output") {
    return undefined;
  }
  const siblingInput = path.join(path.dirname(dir), "input", path.basename(imagePath));
  return siblingInput;
}

async function deleteImageRecord(record: ImageRecord): Promise<DeleteResult> {
  const targets = [record.absPath];
  if (record.labelPath) {
    targets.push(record.labelPath);
  }
  if (record.pairInputPath) {
    targets.push(record.pairInputPath);
  }

  const deleted: string[] = [];
  const failed: Array<{ path: string; message: string }> = [];
  let manifestUpdated = false;

  for (const target of targets) {
    try {
      await fs.unlink(target);
      deleted.push(target);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        continue;
      }
      failed.push({ path: target, message: err.message });
    }
  }

  if (!failed.length) {
    manifestUpdated = await tryRemoveManifestRow(record);
  }

  return { deleted, failed, manifestUpdated };
}

async function tryRemoveManifestRow(record: ImageRecord): Promise<boolean> {
  const imageDir = path.dirname(record.absPath);
  const datasetRoot = path.basename(imageDir) === "output" ? path.dirname(imageDir) : imageDir;
  const manifestPath = path.join(datasetRoot, "manifest_kept.csv");
  try {
    const content = await fs.readFile(manifestPath, "utf8");
    const lines = content.split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length <= 1) {
      return false;
    }

    const header = lines[0];
    const rows = lines.slice(1);
    const outputName = path.basename(record.absPath);
    const labelName = record.labelPath ? path.basename(record.labelPath) : "";
    const pairInputName = record.pairInputPath ? path.basename(record.pairInputPath) : "";

    const keptRows = rows.filter((line) => {
      return !(
        line.includes(`output/${outputName}`) ||
        (labelName && line.includes(`output/${labelName}`)) ||
        (pairInputName && line.includes(`input/${pairInputName}`))
      );
    });

    if (keptRows.length === rows.length) {
      return false;
    }

    await fs.writeFile(manifestPath, `${header}\n${keptRows.join("\n")}\n`, "utf8");
    return true;
  } catch {
    return false;
  }
}

async function translateToChinese(text: string): Promise<string> {
  if (!text.trim()) {
    return "";
  }
  const endpoint = vscode.workspace
    .getConfiguration("imageManager")
    .get<string>("translateEndpoint", "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=");

  try {
    const response = await fetch(`${endpoint}${encodeURIComponent(text)}`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as unknown[];
    if (Array.isArray(data) && Array.isArray(data[0])) {
      return (data[0] as unknown[])
        .map((part) => (Array.isArray(part) ? String(part[0] ?? "") : ""))
        .join("");
    }
    return JSON.stringify(data);
  } catch (error) {
    return `翻译失败: ${(error as Error).message}`;
  }
}

function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "main.js"));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "main.css"));
  const nonce = String(Date.now());

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>Image Manager</title>
</head>
<body>
  <div class="app">
    <aside class="sidebar">
      <div class="sidebar-header">
        <h1>Image Manager</h1>
        <p id="folder-name"></p>
        <div class="controls">
          <label class="control">
            <span>Thumb</span>
            <input id="thumb-size" type="range" min="110" max="240" step="10" value="150" />
          </label>
        </div>
      </div>
      <div id="grid-scroll" class="grid-scroll">
        <div id="grid" class="grid"></div>
      </div>
    </aside>
  </div>
  <div id="lightbox" class="lightbox hidden">
    <div id="lightbox-backdrop" class="lightbox-backdrop"></div>
    <div class="lightbox-shell">
      <button id="nav-prev" class="nav-button nav-prev" title="Previous image">‹</button>
      <div class="lightbox-panel">
        <div class="preview-toolbar">
          <div class="preview-status" id="preview-status"></div>
          <div class="preview-actions">
            <button id="delete-button" class="danger">Delete</button>
            <button id="open-button">Open File</button>
            <button id="close-button">Close</button>
          </div>
        </div>
        <div class="image-stage">
          <img id="preview-image" alt="" />
          <button id="label-chip" class="label-chip" title="Label tools">
            <span>🏷</span>
          </button>
          <div id="label-popover" class="label-popover hidden">
            <div class="label-actions">
              <button id="copy-label-button">Copy Label</button>
              <button id="translate-label-button">Translate</button>
            </div>
            <pre id="label-text"></pre>
            <div id="label-translation" class="label-translation hidden"></div>
          </div>
        </div>
        <div class="meta">
          <div id="lightbox-name" class="meta-name"></div>
          <div id="lightbox-path" class="meta-path"></div>
        </div>
      </div>
      <button id="nav-next" class="nav-button nav-next" title="Next image">›</button>
    </div>
  </div>
  <div id="context-menu" class="context-menu hidden">
    <button id="context-delete">Delete</button>
    <button id="context-open">Open File</button>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
