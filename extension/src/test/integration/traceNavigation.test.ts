import * as assert from 'assert';
import * as vscode from 'vscode';
import { RqmlParser } from '../../services/rqmlParser';
import { RqmlTracesProvider } from '../../views/rqmlTracesProvider';

suite('Traces sidebar navigation', () => {
  // REQ-UI-006K, REQ-UI-006M: Test the commands attached to the actual sidebar rows.
  test('opens file traces relative to the spec and preserves item navigation', async () => {
    const extension = vscode.extensions.getExtension('rqml.rqml-vscode');
    assert.ok(extension);
    const specUri = vscode.Uri.joinPath(extension.extensionUri, 'src', 'requirements.rqml');
    const document = await new RqmlParser().parseText(`
      <rqml xmlns="https://rqml.org/schema/2.2.0" version="2.2.0" docId="DOC-TRACE">
        <meta><title>Trace navigation</title><system>Example</system></meta>
        <requirements>
          <req id="REQ-TRACE" type="FR" title="Example"><statement>Example behavior.</statement></req>
          <req id="REQ-LOCAL" type="FR" title="Local"><statement>Local behavior.</statement></req>
        </requirements>
        <trace>
          <edge id="E-FILE" type="implements" from="views/rqmlTracesProvider.ts" to="REQ-TRACE"/>
          <edge id="E-LINE" type="verifiedBy" from="REQ-TRACE" to="file:services/rqmlParser.ts#L3-L5"/>
          <edge id="E-ITEM" type="dependsOn" from="REQ-TRACE" to="REQ-LOCAL"/>
          <edge id="E-DOC" type="dependsOn" from="REQ-TRACE" to="rqml:other/spec.rqml#REQ-OTHER"/>
          <edge id="E-URL" type="implements" from="https://example.com/source.ts" to="REQ-TRACE"/>
        </trace>
      </rqml>
    `, specUri);
    const requirement = document.sections.get('requirements')?.items.find(item => item.id === 'REQ-TRACE');
    assert.ok(requirement);
    const provider = new RqmlTracesProvider();
    provider.setDocument(document);
    provider.setSelectedNode({ type: 'item', label: 'Example', id: requirement.id, item: requirement });
    const rows = new Map(provider.getChildren().map(row => [row.traceId, provider.getTreeItem(row)]));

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
});
