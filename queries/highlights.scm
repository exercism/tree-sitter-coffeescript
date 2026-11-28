(comment) @comment

(string) @string
(escape_sequence) @string.escape
(interpolation
  "}" @punctuation.special) @embedded
(regex) @string.regexp
(number) @number
(boolean) @boolean
[(null) (undefined)] @constant.builtin
[(this) (super)] @variable.builtin

(identifier) @variable
(property_identifier) @property
(shorthand_property_identifier) @property
(this_member
  property: (property_identifier) @property)

(parameter (identifier) @variable.parameter)

(pair
  key: (property_identifier) @function.method
  value: (function))
(assignment
  left: (identifier) @function
  right: (function))
(call_expression
  function: (identifier) @function.call)
(call_expression
  function: (member_expression
    property: (property_identifier) @function.method.call))
(implicit_call
  function: (identifier) @function.call)
(implicit_call
  function: (member_expression
    property: (property_identifier) @function.method.call))

(class
  name: (identifier) @type)
(class
  superclass: (identifier) @type)

[
  "if" "unless" "then" "else" "switch" "when"
  "for" "own" "in" "of" "from" "by" "while" "until" "loop"
  "try" "catch" "finally" "return" "throw" "yield" "await"
  "class" "extends" "new" "do"
  "and" "or" "not" "is" "isnt" "instanceof" "typeof" "delete"
] @keyword

(break_statement) @keyword
(continue_statement) @keyword
(debugger_statement) @keyword

["->" "=>"] @keyword.function

[
  "=" "+=" "-=" "*=" "/=" "%=" "**=" "//=" "%%=" "<<=" ">>=" ">>>="
  "&=" "|=" "^=" "||=" "&&=" "?="
  "+" "-" "*" "/" "%" "**" "//" "%%" "<<" ">>" ">>>"
  "&" "|" "^" "~" "!" "&&" "||" "==" "!=" "<" ">" "<=" ">="
  "++" "--" "?" ".." "..."
] @operator

["(" ")" "[" "]" "{" "}"] @punctuation.bracket
["," "." "?." "::" ":" ";"] @punctuation.delimiter
