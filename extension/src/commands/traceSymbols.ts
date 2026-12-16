import * as vscode from 'vscode';

type EditorSymbol = vscode.DocumentSymbol | vscode.SymbolInformation;

let latestRequest = 0;

/** Collect exact matches from both hierarchical and flat document symbol providers. */
function matchingRanges(symbols: EditorSymbol[], uri: vscode.Uri, name: string): vscode.Range[] {
  const matches: vscode.Range[] = [];
  for (const symbol of symbols) {
    // VS Code can return hierarchical symbols with both selectionRange and location.
    if ('selectionRange' in symbol) {
      if (symbol.name === name) {
        matches.push(symbol.selectionRange);
      }
      matches.push(...matchingRanges(symbol.children, uri, name));
    } else if (symbol.name === name && symbol.location.uri.toString() === uri.toString()) {
      const start = symbol.location.range.start;
      matches.push(new vscode.Range(start, start));
    }
  }
  return matches;
}

/** Open the trace target before looking up its named anchor, so the file is available on lookup failure. */
export async function openTraceSymbol(uri: vscode.Uri, anchor: string): Promise<void> {
  const request = ++latestRequest;
  const document = await vscode.workspace.openTextDocument(uri);
  if (request !== latestRequest) {
    return;
  }
  const editor = await vscode.window.showTextDocument(document);
  const selection = editor.selection;

  let name = anchor;
  let symbols: EditorSymbol[] | undefined;
  try {
    name = decodeURIComponent(anchor);
    symbols = await vscode.commands.executeCommand<EditorSymbol[]>(
      'vscode.executeDocumentSymbolProvider', document.uri
    );
  } catch {
    // A malformed fragment or a provider failure leaves the file open.
  }

  // A slow provider must not move the cursor after a newer click or editor interaction.
  if (request !== latestRequest || vscode.window.activeTextEditor !== editor || !editor.selection.isEqual(selection)) {
    return;
  }

  const matches = matchingRanges(symbols ?? [], document.uri, name);
  const target = matches[0];
  // Multiple providers can report the same declaration.
  if (!target || matches.some(match => !match.start.isEqual(target.start))) {
    void vscode.window.showInformationMessage(`RQML: Could not locate a unique symbol named "${name}".`);
    return;
  }

  editor.selection = new vscode.Selection(target.start, target.end);
  editor.revealRange(target, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}
