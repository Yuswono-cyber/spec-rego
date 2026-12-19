// L022-some: `some x, y`: declared locals and their scope. Its row is in DESIGN.md "Leaves".
//
// OPA's parser reads `some` as a declaration of variable terms, comma separated, whose scope and errors are the
// locals stage's (L012-assign, which declares every Some node's vars and reports `declared var <x> unused`,
// `var x declared above` and `var x assigned above`). Two whole-term forms belong to `some … in` (L024-some-in,
// landed): a single term and a key/value pair, each followed by `in` — patterns included (`some {"a": k} in xs`,
// `some "a", v in obj`), read tighter than `in` itself — so this entry reads the first term, hands the pair of
// them over to that leaf's `some in` entry when `in` follows, and refuses `with` on a declaration, as OPA's
// parser does (`unexpected with keyword`). Any non-variable term of a plain declaration is a parse error, compared
// by its code alone (DESIGN.md "Errors").
//
// Evaluating a declaration is nothing: OPA's compiler lifts every declared var into the body's locals, and the
// literal itself always holds, so the node's evaluator yields the env unchanged. The evaluation core answers an
// unlanded `Some` the same reduced way (DESIGN.md "The seed"); registering the real entry retires it.

import { afterStages } from '../core/compile.js';
import { syntaxOf } from '../core/registry.js';
import { defineNode, defineSyntax } from '../core/registry.js';

// The entry refuses `with` on a declaration: OPA's parser has no some-with form.
function requireVar(p, term) {
  if (term.kind !== 'Var') p.fail('expected var');
  return term;
}

function parseSome(p, token) {
  const first = p.parseTerm(11);
  if (p.at('in')) {
    const someIn = syntaxOf('literal', 'some in');
    return someIn(p, token, first, undefined);
  }
  if (p.accept(',')) {
    const second = p.parseTerm(11);
    if (p.at('in')) {
      const someIn = syntaxOf('literal', 'some in');
      return someIn(p, token, first, second);
    }
    const vars = [requireVar(p, first), requireVar(p, second)];
    while (p.accept(',')) vars.push(requireVar(p, p.parseTerm(11)));
    if (p.at('with')) p.fail('unexpected with keyword');
    return { kind: 'Some', text: p.text(token), vars, negated: false, with: [] };
  }
  const vars = [requireVar(p, first)];
  if (p.at('with')) p.fail('unexpected with keyword');
  return { kind: 'Some', text: p.text(token), vars, negated: false, with: [] };
}

function* evalSome(literal, env) {
  yield env;
}

// A declared local read by `==` is unified, as the planner-ir cases answer it (`some foo` then
// `foo == input.foos[foo]` binds foo to the ref's fixpoint): the comparison of a local is the
// unification of L013-unify. OPA's compiler rewrites the equality, so this leaf does too: once every
// stage has passed, each `equal` call with a variable a `some` (or a `some … in` pattern, or an
// `every`'s key/value) declared in scope as an operand has its target turned to the special `eq`.
// Every other `equal` call keeps the comparison the core gives it.
function rewriteCall(node, declared) {
  const { target } = node;
  if (target?.kind === 'builtin' && target.name === 'equal' && node.args.length === 2
    && node.args.some((arg) => arg.kind === 'Var' && declared(arg.name))) {
    node.target = { kind: 'builtin', name: 'eq' };
  }
}

const declareAll = (scope, terms) => terms.forEach((term) => {
  if (term.kind === 'Var') scope.add(term.name);
});

function visitTerms(node, scopes, declared) {
  if (node === null || node === undefined || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item) => visitTerms(item, scopes, declared));
    return;
  }
  if (node.kind === 'Some') return declareAll(scopes[scopes.length - 1], node.vars);
  if (node.kind === 'SomeIn') {
    declareAll(scopes[scopes.length - 1], [node.key, node.value].filter((term) => term !== null));
  }
  if (node.kind === 'Every') {
    declareAll(scopes[scopes.length - 1], [node.key, node.value].filter((term) => term !== null && term !== undefined));
  }
  if (node.kind === 'Call') rewriteCall(node, declared);
  // A negated literal keeps the comparison it had: OPA refuses a negation over an unbound local, and the
  // unification must not bind inside a `not`.
  if (node.negated === true) {
    (node.with ?? []).forEach((modifier) => visitTerms(modifier?.value, scopes, declared));
    return;
  }
  if (Array.isArray(node.body)) {
    scopes.push(new Set());
    node.body.forEach((literal) => visitTerms(literal, scopes, declared));
    scopes.pop();
    return;
  }
  if (node.kind === 'And' || node.kind === 'Or') {
    for (const [side, flag] of [['left', node.explicitLeft], ['right', node.explicitRight]]) {
      if (flag !== false) scopes.push(new Set());
      visitTerms(node[side], scopes, declared);
      if (flag !== false) scopes.pop();
    }
    return;
  }
  for (const [field, child] of Object.entries(node)) {
    if (field !== 'vars' && field !== 'fn') visitTerms(child, scopes, declared);
  }
}

function unifyDeclaredEquals({ modules, query }) {
  const scopes = [new Set()];
  const declared = (name) => {
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(name)) return true;
    return false;
  };
  modules.forEach((module) => visitTerms(module, scopes, declared));
  visitTerms(query, scopes, declared);
}

defineSyntax('literal', 'some', parseSome);
defineNode('Some', evalSome);
afterStages(unifyDeclaredEquals);
