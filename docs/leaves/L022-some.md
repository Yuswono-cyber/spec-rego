# L022-some: `some x, y`

Declared locals and their scope, as OPA v1.23.0 reads them. `some` is a declaration of
variable terms, comma separated; a term followed by `in` — a single term or a key/value pair,
patterns included — belongs to `some … in` (L024-some-in), which this entry hands the pair of
terms over to, read tighter than `in` itself. A non-variable term on a plain declaration is a
parse error (`expected var`), and `with` on a declaration is refused (`unexpected with
keyword`), as OPA's parser refuses both.

The declared variables' scope and its errors are the locals stage's (L012-assign): `declared
var <x> unused`, `var <x> assigned above`, `arg <x> redeclared`. Evaluating the declaration
itself is nothing: the literal always holds, and the node's evaluator yields the env unchanged.

OPA's compiler unifies the equality of a declared local, so this leaf does the same as a last
rewrite of the compiled program: an `equal` call with a variable a `some` (or a `some … in`
pattern, or an `every`'s key/value) declared in scope as an operand has its target turned to
the special `eq` of L013-unify. The planner-ir cases answer the shape that way —
`some foo` then `foo == input.foos[foo]` binds foo to the ref's fixpoint — while the same
comparison with no ref to iterate leaves the var unsafe, and a `not` keeps the comparison it
had, since OPA refuses a negation over an unbound local.
