// L022-some: `some x, y`: declared locals and their scope. Expected outcomes are OPA v1.23.0's
// (the planner-ir equality of a declared local is the unification of L013-unify).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const throws = (fn, code, message) => assert.throws(fn, (error) => error.name === 'RegoError'
  && error.code === code && (message === undefined || error.message === message));

const module = (rule) => `package t\n${rule}\n`;

test('a declaration holds, and its var binds by unification in the query', () => {
  assert.deepEqual(JSON.parse(rego({ query: 'some x; x = 1' }))
    .map((row) => row.bindings), [{ x: 1 }]);
  assert.deepEqual(JSON.parse(rego({ query: 'some x, y; x = 1; y = 2' }))
    .map((row) => row.bindings), [{ x: 1, y: 2 }]);
});

test('a declared local read by == is unified: the ref iterates to its fixpoint', () => {
  const bindings = JSON.parse(rego({
    modules: [module('p := foo if {\n\tsome foo\n\tfoo == input.foos[foo]\n}')],
    query: 'data.t.p = x',
    input: '{"foos":[2,1,0]}',
  })).map((row) => row.bindings);
  assert.deepEqual(bindings, [{ x: 1 }]);
});

test('the same shape with no fixpoint yields nothing', () => {
  const rows = JSON.parse(rego({
    modules: [module('p if {\n\tsome foo\n\tfoo == input.foos[foo]\n}')],
    query: 'data.t.p = x',
    input: '{"foos":["foo"]}',
  }));
  assert.deepEqual(rows, []);
});

test('a comparison with no ref on the other side leaves the var unsafe', () => {
  throws(() => rego({ modules: [module('p := w if {\n\tsome w\n\tw == 1\n}')], query: 'data.t.p = x' }),
    'rego_unsafe_var_error', 'var w is unsafe');
});

test('a some var declared in one rule does not bind in another rule or inside a negation', () => {
  throws(() => rego({ modules: [module('p := 1 if { some w\n\tw == 1\n}\nq := w if { w == 9 }')],
    query: 'data.t.q = x' }), 'rego_unsafe_var_error');
  throws(() => rego({ modules: [module('p := true if {\n\tsome w\n\tnot w == 5\n}')], query: 'data.t.p = x' }),
    'rego_unsafe_var_error');
});

test('the locals stage refuses redeclaration, an unused var and a non-var term', () => {
  throws(() => rego({ query: 'x := 1; some x' }), 'rego_compile_error', 'var x assigned above');
  throws(() => rego({ modules: [module('p := 1 if { some x\n\tp == 2\n}')], query: 'data.t.p = x' }),
    'rego_compile_error', 'declared var x unused');
  throws(() => rego({ modules: [module('p := 1 if { some _ }')], query: 'data.t.p = x' }),
    'rego_compile_error', 'declared var _ unused');
  throws(() => rego({ modules: [module('p := 1 if { some x.y\n\tx.y == 1\n}')], query: 'data.t.p = x' }),
    'rego_parse_error');
  throws(() => rego({ modules: [module('p := 1 if { some 1\n\tp == 2\n}')], query: 'data.t.p = x' }),
    'rego_parse_error');
});

test('with on a declaration is refused, as OPA refuses it', () => {
  throws(() => rego({ modules: [module('p := 1 if { some x with input as 1\n\tx == 1\n}')], query: 'data.t.p = x' }),
    'rego_parse_error', 'unexpected with keyword');
});

test('a pair of terms followed by in belongs to some-in', () => {
  assert.deepEqual(JSON.parse(rego({ query: 'some x, y in [1, 2]' }))
    .map((row) => row.bindings), [{ x: 0, y: 1 }, { x: 1, y: 2 }]);
});
