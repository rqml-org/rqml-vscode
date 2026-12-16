import * as assert from 'assert';
import * as vscode from 'vscode';
import { RqmlParser } from '../../services/rqmlParser';
import { RqmlTracesProvider } from '../../views/rqmlTracesProvider';

/** Build the actual sidebar rows for traces attached to the fixture requirement. */
async function traceRows(specUri: vscode.Uri, edges: string): Promise<Map<string, vscode.TreeItem>> {
  const document = await new RqmlParser().parseText(`
      <rqml xmlns="https://rqml.org/schema/2.2.0" version="2.2.0" docId="DOC-TRACE">
        <meta><title>Trace navigation</title><system>Example</system></meta>
        <requirements>
          <req id="REQ-TRACE" type="FR" title="Example"><statement>Example behavior.</statement></req>
          <req id="REQ-LOCAL" type="FR" title="Local"><statement>Local behavior.</statement></req>
        </requirements>
        <trace>${edges}</trace>
      </rqml>
    `, specUri);
  const requirement = document.sections.get('requirements')?.items.find(item => item.id === 'REQ-TRACE');
  assert.ok(requirement);
  const provider = new RqmlTracesProvider();
  provider.setDocument(document);
  provider.setSelectedNode({ type: 'item', label: 'Example', id: requirement.id, item: requirement });
  return new Map(provider.getChildren().map(row => [row.traceId, provider.getTreeItem(row)]));
}

suite('Traces sidebar navigation', () => {
  // REQ-UI-006K, REQ-UI-006M: Test the commands attached to the actual sidebar rows.
  test('opens file traces relative to the spec and preserves item navigation', async () => {
    const extension = vscode.extensions.getExtension('rqml.rqml-vscode');
    assert.ok(extension);
    const specUri = vscode.Uri.joinPath(extension.extensionUri, 'src', 'requirements.rqml');
    const rows = await traceRows(specUri, `
          <edge id="E-FILE" type="implements" from="views/rqmlTracesProvider.ts" to="REQ-TRACE"/>
          <edge id="E-LINE" type="verifiedBy" from="REQ-TRACE" to="file:services/rqmlParser.ts#L3-L5"/>
          <edge id="E-ITEM" type="dependsOn" from="REQ-TRACE" to="REQ-LOCAL"/>
          <edge id="E-DOC" type="dependsOn" from="REQ-TRACE" to="rqml:other/spec.rqml#REQ-OTHER"/>
          <edge id="E-URL" type="implements" from="https://example.com/source.ts" to="REQ-TRACE"/>
    `);

    const file = rows.get('E-FILE')?.command;
    assert.strictEqual(file?.command, 'vscode.open');
    await vscode.commands.executeCommand(file.command, ...(file.arguments ?? []));
    assert.strictEqual(vscode.window.activeTextEditor?.document.uri.toString(),
      vscode.Uri.joinPath(extension.extensionUri, 'src', 'views', 'rqmlTracesProvider.ts').toString());

    const line = rows.get('E-LINE')?.command;
    assert.strictEqual(line?.command, 'vscode.open');
    await vscode.commands.executeCommand(line.command, ...(line.arguments ?? []));
    assert.strictEqual(vscode.window.activeTextEditor?.document.uri.toString(),
      vscode.Uri.joinPath(extension.extensionUri, 'src', 'services', 'rqmlParser.ts').toString());
    assert.strictEqual(vscode.window.activeTextEditor?.selection.active.line, 2);

    assert.deepStrictEqual(rows.get('E-ITEM')?.command?.arguments, ['REQ-LOCAL']);
    assert.strictEqual(rows.get('E-ITEM')?.command?.command, 'rqml-vscode.navigateToItem');
    for (const id of ['E-DOC', 'E-URL']) {
      assert.ok(rows.get(id));
      assert.strictEqual(rows.get(id)?.command, undefined);
    }
  });

  // REQ-UI-006N: Exercise the sidebar command with deterministic document symbols.
  test('reveals a unique named anchor and keeps the file open for unresolved anchors', async () => {
    const extension = vscode.extensions.getExtension('rqml.rqml-vscode');
    assert.ok(extension);
    await extension.activate();

    const fixtures = vscode.Uri.joinPath(extension.extensionUri, 'src', 'test', 'fixtures');
    const specUri = vscode.Uri.joinPath(fixtures, 'spec-2.2.0.rqml');
    const fileUri = vscode.Uri.joinPath(fixtures, 'src', 'thing.ts');
    const rows = await traceRows(specUri, `
      <edge id="E-NAMED" type="implements" from="src/thing.ts#th%69ng" to="REQ-TRACE"/>
      <edge id="E-AMBIGUOUS" type="verifiedBy" from="REQ-TRACE" to="src/thing.ts#Duplicate"/>
      <edge id="E-MISSING" type="verifiedBy" from="REQ-TRACE" to="src/thing.ts#Missing"/>
    `);

    const identifier = new vscode.Range(0, 13, 0, 18);
    const wholeLine = new vscode.Range(0, 0, 0, 22);
    const beginning = new vscode.Range(0, 0, 0, 0);
    const parent = new vscode.DocumentSymbol('Container', '', vscode.SymbolKind.Module, wholeLine, beginning);
    parent.children = [
      new vscode.DocumentSymbol('thing', '', vscode.SymbolKind.Constant, wholeLine, identifier),
      new vscode.DocumentSymbol('Duplicate', '', vscode.SymbolKind.Constant, wholeLine, beginning),
      new vscode.DocumentSymbol('Duplicate', '', vscode.SymbolKind.Constant, wholeLine, identifier),
    ];
    const symbols = vscode.languages.registerDocumentSymbolProvider(
      { scheme: 'file', pattern: new vscode.RelativePattern(fixtures, 'src/thing.ts') },
      { provideDocumentSymbols: () => [parent] }
    );

    try {
      const named = rows.get('E-NAMED')?.command;
      assert.ok(named);
      await vscode.commands.executeCommand(named.command, ...(named.arguments ?? []));
      const editor = vscode.window.activeTextEditor;
      assert.ok(editor);
      assert.strictEqual(editor.document.uri.toString(), fileUri.toString());
      assert.ok(editor.selection.isEqual(identifier));

      for (const id of ['E-AMBIGUOUS', 'E-MISSING']) {
        const unresolved = rows.get(id)?.command;
        assert.ok(unresolved);
        editor.selection = new vscode.Selection(beginning.start, beginning.end);
        await vscode.commands.executeCommand(unresolved.command, ...(unresolved.arguments ?? []));
        assert.strictEqual(vscode.window.activeTextEditor?.document.uri.toString(), fileUri.toString());
        assert.ok(editor.selection.isEqual(beginning));
      }
    } finally {
      symbols.dispose();
    }
  });
});
