# tree-sitter-coffeescript

This is a [tree-sitter](https://tree-sitter.github.io/) grammar for CoffeeScript 2, the version taught on [Exercism's CoffeeScript track](https://github.com/exercism/coffeescript).
Exercism's representer uses it to parse students' solutions, so that solutions which differ only in formatting and names can share a mentor's feedback.
Its language name is `coffeescript`.

## What it parses

The grammar covers the CoffeeScript used in Exercism solutions:

- Indented blocks, with an external scanner (`src/scanner.c`) that tracks indentation.
- Calls without brackets (`push x`, `slice -3`, `new Error "message"`). The scanner uses the spaces around an operator to tell a call from an operator, as CoffeeScript does: `a -1` is a call and `a - 1` is a subtraction.
- Method chains on new lines, including chains that carry on after an indented function argument.
- Classes, static members (`@name:`), `extends` and `super`.
- `if`, `unless`, `switch`, `for ... in/of/from`, `while`, `until`, `loop`, `try`, postfix conditions and loops, and comprehensions.
- Objects with and without braces, arrays, ranges, slices, splats and destructuring.
- Strings with interpolation, block strings, regular expressions and block regular expressions.

The tree names identifiers, property names, functions, parameters, calls, literals, comments and blocks.

## What it doesn't parse yet

- Embedded JavaScript in backticks.
- `import` and `export`.
- The operators `or=` and `and=`. The operators `!in` and `!of` parse without an error, but as a call.
- Tagged template strings.

An inline function body ends before a postfix `if`, `while` or `for`. In `f = -> x for x in xs`, the tree puts the comprehension around the whole assignment, while CoffeeScript puts it inside the function.

## Building and testing

The grammar uses version 0.25.10 of the tree-sitter CLI.

```sh
npm install
npx tree-sitter generate
npx tree-sitter test
```

The tests in `test/corpus/` use code from the track's example solutions and short snippets written for this grammar.

## Licence

MIT. See [LICENSE](LICENSE).
