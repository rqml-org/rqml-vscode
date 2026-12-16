// REQ-UI-006J: Traces view
// REQ-UI-006K: Clickable trace IDs
// REQ-UI-006L: Synchronized view updates
// REQ-UI-006M: Open linked files
// The Traces region of the Sidebar shows trace edges for the selected item.

import * as vscode from 'vscode';
import { TreeNode } from './rqmlTreeProvider';
import { RqmlDocument, getTracesForItem } from '../services/rqmlParser';

/**
 * Trace item shown in the Traces view
 */
interface TraceItem {
  targetLabel: string;
  traceId: string;
  direction: 'outgoing' | 'incoming';
  traceType: string;
  command?: vscode.Command;
}

/** Open a relative file locator in the same filesystem as the specification. */
function openTraceFile(specUri: vscode.Uri, locator: string): vscode.Command | undefined {
  const [filePath, fragment] = locator.replace(/^file:/i, '').split('#', 2);
  if (!filePath || filePath.startsWith('/') || /[\\:?]/.test(filePath)) {
    return undefined;
  }

  const fileUri = vscode.Uri.joinPath(specUri, '..', filePath);
  const lineReference = /^L([1-9]\d*)(?:-L[1-9]\d*)?$/.exec(fragment ?? '');
  if (fragment && !lineReference) {
    return { command: 'rqml-vscode.openTraceSymbol', title: 'Open Linked Symbol', arguments: [fileUri, fragment] };
  }

  const line = Number(lineReference?.[1]);
  const options = Number.isSafeInteger(line)
    ? { selection: new vscode.Range(line - 1, 0, line - 1, 0) }
    : undefined;
  return { command: 'vscode.open', title: 'Open Linked File', arguments: [fileUri, options] };
}

/**
 * RqmlTracesProvider - Provides data for the RQML Traces view.
 * Shows trace edges for the selected tree item.
 */
export class RqmlTracesProvider implements vscode.TreeDataProvider<TraceItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<TraceItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private selectedNode?: TreeNode;
  private document?: RqmlDocument;

  setSelectedNode(node: TreeNode | undefined): void {
    this.selectedNode = node;
    this._onDidChangeTreeData.fire();
  }

  setDocument(doc: RqmlDocument | undefined): void {
    this.document = doc;
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: TraceItem): vscode.TreeItem {
    const arrow = element.direction === 'outgoing' ? '\u2192' : '\u2190';
    const item = new vscode.TreeItem(`${arrow} ${element.traceType}`);

    item.description = element.targetLabel;
    item.tooltip = `${element.direction === 'outgoing' ? 'Depends on' : 'Required by'}: ${element.targetLabel}\nTrace: ${element.traceId}`;
    item.iconPath = new vscode.ThemeIcon('arrow-both', new vscode.ThemeColor('icon.foreground'));
    item.collapsibleState = vscode.TreeItemCollapsibleState.None;
    item.contextValue = 'traceItem';

    item.command = element.command;

    return item;
  }

  getChildren(): TraceItem[] {
    // No item selected
    if (!this.selectedNode) {
      return [];
    }

    // Only show traces for actual items (not root or sections)
    if (this.selectedNode.type !== 'item' || !this.selectedNode.item) {
      return [];
    }

    const document = this.document;
    if (!document) {
      return [];
    }

    const itemId = this.selectedNode.item.id;
    const traces = getTracesForItem(document, itemId);

    if (traces.length === 0) {
      return [];
    }

    return traces.map(({ edge, direction }) => {
      const outgoing = direction === 'outgoing';
      const targetId = outgoing ? edge.to : edge.from;
      const display = outgoing ? edge.toDisplay : edge.fromDisplay;
      const externalUri = outgoing ? edge.toExternalUri : edge.fromExternalUri;
      let command: vscode.Command | undefined;
      if (targetId) {
        command = {
          command: 'rqml-vscode.navigateToItem',
          title: 'Navigate to Item',
          arguments: [targetId],
        };
      } else if (externalUri) {
        command = openTraceFile(document.uri, externalUri);
      }

      return {
        targetLabel: display || targetId || '(external)',
        traceId: edge.id,
        direction,
        traceType: edge.type,
        command,
      };
    });
  }
}
