'use strict';

// ESLint flat-config plugin: no-hardcoded-color
// Gate (decision v1/v4): component/business files must not hardcode hex/rgb color
// literals in style objects — colors come from the semantic token layer only.
// Generated files (src/theme/tokens.ts) and the theme module are exempt via config scope.
// Scans: JSX style={{...}}, StyleSheet.create({...}), and `...Style` variable declarations.

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_RE = /^rgba?\s*\(/;

function isColorLiteral(node) {
  return (
    node &&
    node.type === 'Literal' &&
    typeof node.value === 'string' &&
    (HEX_RE.test(node.value) || RGB_RE.test(node.value))
  );
}

function scanObject(objNode, context) {
  for (const prop of objNode.properties || []) {
    if (prop.type !== 'Property' && prop.type !== 'ObjectProperty') continue;
    if (isColorLiteral(prop.value)) {
      context.report({
        node: prop.value,
        message:
          'Hardcoded color literal in style object — reference a semantic token from src/theme instead (no-hardcoded-color gate).',
      });
    } else if (
      prop.value &&
      (prop.value.type === 'ObjectExpression' || prop.value.type === 'ObjectPattern')
    ) {
      scanObject(prop.value, context);
    }
  }
}

function isStyleObject(node) {
  return node && node.type === 'ObjectExpression';
}

module.exports = {
  rules: {
    'no-hardcoded-color': {
      meta: { type: 'problem', docs: { description: 'Ban hex/rgb literals in style objects' }, schema: [] },
      create(context) {
        return {
          JSXAttribute(node) {
            if (node.name.name !== 'style') return;
            const expr = node.value && node.value.expression;
            if (isStyleObject(expr)) scanObject(expr, context);
          },
          CallExpression(node) {
            const callee = node.callee;
            const isCreate =
              callee &&
              callee.type === 'MemberExpression' &&
              callee.property &&
              callee.property.name === 'create' &&
              callee.object &&
              callee.object.name === 'StyleSheet';
            if (!isCreate) return;
            for (const arg of node.arguments) {
              if (isStyleObject(arg)) scanObject(arg, context);
            }
          },
          VariableDeclarator(node) {
            const id = node.id;
            if (!id || id.type !== 'Identifier') return;
            if (!/style$/i.test(id.name)) return;
            if (isStyleObject(node.init)) scanObject(node.init, context);
          },
        };
      },
    },
  },
};
