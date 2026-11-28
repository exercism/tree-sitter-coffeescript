(function) @local.scope
(class) @local.scope

(parameter (identifier) @local.definition)
(parameter (this_member) @local.definition)
(assignment
  left: (identifier) @local.definition)
(for_expression
  value: (identifier) @local.definition)
(comprehension
  value: (identifier) @local.definition)
(catch_clause
  parameter: (identifier) @local.definition)

(identifier) @local.reference
