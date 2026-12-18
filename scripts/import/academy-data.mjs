import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

// Evaluate only literal data from the course. Never load or execute source project code.
function extract(name, wanted) {
  const path = join(process.argv[2], 'src/data', name + '.ts');
  const ast = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const vars = new Map();
  function value(n) {
    if (ts.isAsExpression(n) || ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression(n))
      return value(n.expression);
    if (ts.isStringLiteralLike(n)) return n.text;
    if (ts.isNumericLiteral(n)) return Number(n.text);
    if (n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword)
      return n.kind === ts.SyntaxKind.TrueKeyword;
    if (n.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isArrayLiteralExpression(n)) return n.elements.map(value);
    if (ts.isObjectLiteralExpression(n)) {
      const o = {};
      for (const p of n.properties) {
        if (ts.isSpreadAssignment(p)) Object.assign(o, value(p.expression));
        else if (p.name.getText(ast) !== 'icon') o[p.name.getText(ast)] = value(p.initializer);
      }
      return o;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)
      return value(n.left) + value(n.right);
    if (ts.isIdentifier(n) && vars.has(n.text)) return value(vars.get(n.text));
    if (ts.isCallExpression(n) && n.expression.getText(ast) === 'profileSchema.parse')
      return value(n.arguments[0]);
    if (ts.isCallExpression(n) && n.expression.getText(ast) === 'command') {
      const fields = [
        'name',
        'category',
        'purpose',
        'example',
        'parameters',
        'output',
        'where',
        'impact',
        'url',
        'related',
      ];
      if (n.arguments.length !== fields.length) throw Error('Command schema changed');
      return Object.fromEntries(n.arguments.map((arg, i) => [fields[i], value(arg)]));
    }
    throw Error(
      'Unsupported source data expression in ' +
        name +
        ' at ' +
        ast.getLineAndCharacterOfPosition(n.pos).line,
    );
  }
  for (const s of ast.statements)
    if (ts.isVariableStatement(s))
      for (const d of s.declarationList.declarations) vars.set(d.name.getText(ast), d.initializer);
  return Object.fromEntries(wanted.map((k) => [k, value(vars.get(k))]));
}
process.stdout.write(
  JSON.stringify({
    ...extract('modules', ['modules']),
    ...extract('reference', ['commands', 'glossary']),
    ...extract('infrastructure', ['initialProfile']),
  }),
);
