/**
 * @file Tree-sitter grammar for CoffeeScript, used by Exercism's representer
 * @author Exercism
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Operator precedence follows the table in CoffeeScript's own grammar
// (src/grammar.coffee), from loosest to tightest.
const PREC = {
  POSTFIX: 1,
  FUNCTION: 2,
  ASSIGN: 3,
  THROW: 4,
  IMPLICIT_CALL: 5,
  EXISTENTIAL_OR: 6,
  OR: 7,
  AND: 8,
  BIT_OR: 9,
  BIT_XOR: 10,
  BIT_AND: 11,
  COMPARE: 12,
  RELATION: 13,
  SHIFT: 14,
  ADD: 15,
  MULTIPLY: 16,
  POWER: 17,
  UNARY: 18,
  UPDATE: 19,
  EXISTENCE: 20,
  NEW: 21,
  CALL: 22,
  MEMBER: 23,
};

const IDENTIFIER = /[A-Za-z_$ -￿][A-Za-z0-9_$ -￿]*/;

const commaSep1 = (rule) => seq(rule, repeat(seq(',', rule)));

module.exports = grammar({
  name: 'coffeescript',

  externals: $ => [
    $._newline,
    $._indent,
    $._dedent,
    // A zero-width token before the first argument of a call without
    // brackets, such as the space in `push x` or `slice -3`.
    $._call_space,
    $._string_content,
    $._heredoc_content,
    $._heregex_content,
    $._interpolation_start,
    $._error_sentinel,
  ],

  extras: $ => [
    /[ \t\r\f]|\\\r?\n/,
    /\n/,
    $.comment,
  ],

  word: $ => $.identifier,

  conflicts: $ => [
    [$._assignable, $._parameter_target],
    [$._primary, $._parameter_target],
  ],

  rules: {
    source_file: $ => optional(seq(
      $._statement,
      repeat(seq($._terminator, $._statement)),
      optional($._terminator),
    )),

    _terminator: $ => choice(
      $._newline,
      seq(';', optional($._newline)),
    ),

    block: $ => seq(
      $._indent,
      $._statement,
      repeat(seq($._terminator, $._statement)),
      optional(';'),
      $._dedent,
    ),

    _statement: $ => choice(
      $._simple_statement,
      $.postfix_conditional,
      $.postfix_loop,
      $.comprehension,
      $.implicit_object,
    ),

    _simple_statement: $ => choice(
      $._expression,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.debugger_statement,
    ),

    // `return if done` is a postfix condition, so this prefers to end the
    // return before a keyword such as `if`.
    return_statement: $ => prec.left(seq('return', optional($._expression))),
    break_statement: _ => 'break',
    continue_statement: _ => 'continue',
    debugger_statement: _ => 'debugger',

    postfix_conditional: $ => prec.left(PREC.POSTFIX, seq(
      field('body', $._statement),
      choice('if', 'unless'),
      field('condition', $._expression),
    )),

    postfix_loop: $ => prec.left(PREC.POSTFIX, seq(
      field('body', $._statement),
      choice('while', 'until'),
      field('condition', $._expression),
      optional(seq('when', field('guard', $._expression))),
    )),

    comprehension: $ => prec.left(PREC.POSTFIX, seq(
      field('body', $._statement),
      $._for_clause,
    )),

    // A run of `key: value` pairs on one line, outside braces.
    implicit_object: $ => prec.right(commaSep1($.pair)),

    _expression: $ => choice(
      $._primary,
      $.assignment,
      $.compound_assignment,
      $.binary_expression,
      $.unary_expression,
      $.update_expression,
      $.existence_expression,
      $.implicit_call,
      $.function,
      $.if_expression,
      $.switch_expression,
      $.for_expression,
      $.while_expression,
      $.loop_expression,
      $.try_expression,
      $.class,
      $.throw_expression,
      $.yield_expression,
      $.await_expression,
      $.do_expression,
      $.new_expression,
    ),

    _primary: $ => choice(
      $.identifier,
      $.number,
      $.string,
      $.regex,
      $.boolean,
      $.null,
      $.undefined,
      $.this,
      $.this_member,
      $.super,
      $.array,
      $.range,
      $.object,
      $.parenthesized_expression,
      $.member_expression,
      $.prototype_expression,
      $.index_expression,
      $.call_expression,
    ),

    // Literals

    identifier: _ => IDENTIFIER,

    number: _ => token(choice(
      /0[xX][0-9a-fA-F_]+n?/,
      /0[bB][01_]+n?/,
      /0[oO][0-7_]+n?/,
      /(\d[\d_]*(\.\d[\d_]*)?|\.\d[\d_]*)([eE][+-]?\d[\d_]*)?n?/,
    )),

    boolean: _ => choice('true', 'false', 'yes', 'no', 'on', 'off'),
    null: _ => 'null',
    undefined: _ => 'undefined',
    this: _ => choice('this', '@'),
    super: _ => 'super',

    this_member: $ => seq(
      '@',
      field('property', alias(token.immediate(IDENTIFIER), $.property_identifier)),
    ),

    string: $ => choice(
      seq('"', repeat(choice($._string_content, $.interpolation, $.escape_sequence)), '"'),
      seq('"""', repeat(choice($._heredoc_content, $.interpolation)), '"""'),
      /'([^'\\]|\\(.|\n))*'/,
      /'''([^']|'[^']|''[^'])*'''/,
    ),

    escape_sequence: _ => token.immediate(/\\(.|\n)/),

    interpolation: $ => seq(
      $._interpolation_start,
      optional($._expression),
      '}',
    ),

    regex: $ => choice(
      token(seq(
        '/',
        /([^\/\\\[\n ]|\\.|\[([^\]\\\n]|\\.)*\])([^\/\\\[\n]|\\.|\[([^\]\\\n]|\\.)*\])*/,
        '/',
        /[gimsuy]*/,
      )),
      seq(
        '///',
        repeat(choice($._heregex_content, $.interpolation)),
        token.immediate(/\/\/\/[gimsuy]*/),
      ),
    ),

    array: $ => seq(
      '[',
      optional($._newline),
      optional(seq(
        $._array_element,
        repeat(seq($._separator, $._array_element)),
        optional(','),
      )),
      ']',
    ),

    _array_element: $ => choice($._expression, $.splat),

    _separator: $ => choice(',', $._newline, seq(',', $._newline)),

    splat: $ => prec(PREC.UNARY, choice(
      seq($._expression, '...'),
      seq('...', $._expression),
    )),

    range: $ => seq(
      '[',
      field('start', $._expression),
      field('operator', choice('..', '...')),
      field('end', $._expression),
      ']',
    ),

    object: $ => seq(
      '{',
      optional($._newline),
      optional(seq(
        $._object_member,
        repeat(seq($._separator, $._object_member)),
        optional(','),
      )),
      '}',
    ),

    _object_member: $ => choice(
      $.pair,
      alias($.identifier, $.shorthand_property_identifier),
      $.this_member,
      $.splat,
    ),

    pair: $ => prec.right(seq(
      field('key', $._property_key),
      ':',
      field('value', choice($._expression, $.block)),
    )),

    _property_key: $ => choice(
      alias($.identifier, $.property_identifier),
      $.string,
      $.number,
      $.this_member,
    ),

    parenthesized_expression: $ => seq(
      '(',
      choice(
        $._statement,
        seq($._indent, $._statement, repeat(seq($._terminator, $._statement)), $._dedent),
      ),
      ')',
    ),

    // Accessing and calling

    // The object can be a call without brackets, for a chain that carries on
    // after an indented function argument:
    //   list
    //     .map (x) ->
    //       x * 2
    //     .join ''
    member_expression: $ => prec(PREC.MEMBER, seq(
      field('object', choice($._primary, $.implicit_call)),
      choice('.', '?.'),
      field('property', alias($.identifier, $.property_identifier)),
    )),

    prototype_expression: $ => prec.right(PREC.MEMBER, seq(
      field('object', $._primary),
      choice('::', '?::'),
      optional(field('property', alias($.identifier, $.property_identifier))),
    )),

    index_expression: $ => prec(PREC.MEMBER, seq(
      field('object', $._primary),
      choice(token.immediate('['), '?['),
      field('index', choice($._expression, $.slice)),
      ']',
    )),

    slice: $ => seq(
      optional(field('start', $._expression)),
      field('operator', choice('..', '...')),
      optional(field('end', $._expression)),
    ),

    call_expression: $ => prec(PREC.CALL, seq(
      field('function', $._primary),
      optional(token.immediate('?')),
      field('arguments', $.arguments),
    )),

    arguments: $ => seq(
      token.immediate('('),
      optional($._newline),
      optional(seq(
        $._argument,
        repeat(seq($._separator, $._argument)),
        optional(','),
      )),
      ')',
    ),

    _argument: $ => choice($._expression, $.splat, $.pair),

    implicit_call: $ => prec.right(PREC.IMPLICIT_CALL, seq(
      field('function', choice($._primary, $.new_expression)),
      $._call_space,
      field('arguments', alias($._implicit_arguments, $.arguments)),
    )),

    _implicit_arguments: $ => prec.right(seq(
      $._argument,
      repeat(seq(',', optional($._newline), $._argument)),
    )),

    new_expression: $ => prec.right(PREC.NEW, seq(
      'new',
      field('constructor', $._primary),
    )),

    // Operators

    assignment: $ => prec.right(PREC.ASSIGN, seq(
      field('left', $._assignable),
      '=',
      field('right', choice($._expression, $.block, $.implicit_object)),
    )),

    compound_assignment: $ => prec.right(PREC.ASSIGN, seq(
      field('left', $._assignable),
      field('operator', choice(
        '+=', '-=', '*=', '/=', '%=', '**=', '//=', '%%=',
        '<<=', '>>=', '>>>=', '&=', '|=', '^=', '||=', '&&=', '?=',
      )),
      field('right', choice($._expression, $.block)),
    )),

    _assignable: $ => choice(
      $.identifier,
      $.this_member,
      $.member_expression,
      $.prototype_expression,
      $.index_expression,
      $.array,
      $.object,
    ),

    binary_expression: $ => {
      const table = [
        [PREC.EXISTENTIAL_OR, '?'],
        [PREC.OR, choice('||', 'or')],
        [PREC.AND, choice('&&', 'and')],
        [PREC.BIT_OR, '|'],
        [PREC.BIT_XOR, '^'],
        [PREC.BIT_AND, '&'],
        [PREC.COMPARE, choice('==', '!=', 'is', 'isnt', '<', '>', '<=', '>=')],
        [PREC.RELATION, choice('in', 'of', 'instanceof', seq('not', 'in'), seq('not', 'of'), seq('not', 'instanceof'))],
        [PREC.SHIFT, choice('<<', '>>', '>>>')],
        [PREC.ADD, choice('+', '-')],
        [PREC.MULTIPLY, choice('*', '/', '%', '//', '%%')],
      ];
      return choice(
        ...table.map(([p, op]) => prec.left(p, seq(
          field('left', $._expression),
          field('operator', op),
          field('right', $._expression),
        ))),
        prec.right(PREC.POWER, seq(
          field('left', $._expression),
          field('operator', '**'),
          field('right', $._expression),
        )),
      );
    },

    unary_expression: $ => prec.right(PREC.UNARY, seq(
      field('operator', choice('!', 'not', '-', '+', '~', 'typeof', 'delete')),
      field('argument', $._expression),
    )),

    update_expression: $ => prec.left(PREC.UPDATE, choice(
      seq(field('argument', $._expression), field('operator', choice('++', '--'))),
      seq(field('operator', choice('++', '--')), field('argument', $._expression)),
    )),

    existence_expression: $ => prec(PREC.EXISTENCE, seq(
      field('argument', $._primary),
      token.immediate('?'),
    )),

    throw_expression: $ => prec.right(PREC.THROW, seq('throw', $._expression)),
    yield_expression: $ => prec.right(PREC.THROW, seq('yield', optional($._expression))),
    await_expression: $ => prec.right(PREC.UNARY, seq('await', $._expression)),
    do_expression: $ => prec.right(PREC.UNARY, seq('do', $._expression)),

    // Functions and classes

    function: $ => prec.right(PREC.FUNCTION, seq(
      optional(field('parameters', $.parameters)),
      choice('->', '=>'),
      optional(field('body', choice($.block, $._simple_statement))),
    )),

    parameters: $ => prec.dynamic(1, seq(
      '(',
      optional(seq(
        $.parameter,
        repeat(seq($._separator, $.parameter)),
        optional(','),
      )),
      ')',
    )),

    parameter: $ => choice(
      seq($._parameter_target, optional(seq('=', field('default', $._expression)))),
      seq($._parameter_target, '...'),
      seq('...', $._parameter_target),
    ),

    _parameter_target: $ => choice(
      $.identifier,
      $.this_member,
      $.array,
      $.object,
    ),

    class: $ => prec.right(seq(
      'class',
      optional(field('name', choice($.identifier, $.this_member))),
      optional(seq('extends', field('superclass', $._expression))),
      optional(field('body', $.block)),
    )),

    // Control flow

    if_expression: $ => prec.right(seq(
      choice('if', 'unless'),
      field('condition', $._expression),
      $._body,
      optional(field('alternative', $.else_clause)),
    )),

    else_clause: $ => seq('else', choice($.block, $._simple_statement)),

    _body: $ => choice(
      field('body', $.block),
      seq('then', field('body', $._simple_statement)),
    ),

    switch_expression: $ => seq(
      'switch',
      optional(field('value', $._expression)),
      $._indent,
      repeat1($.when_clause),
      optional($.else_clause),
      $._dedent,
    ),

    when_clause: $ => seq(
      'when',
      commaSep1($._expression),
      $._body,
    ),

    for_expression: $ => prec.right(seq($._for_clause, $._body)),

    _for_clause: $ => seq(
      'for',
      choice(
        seq(
          optional('own'),
          field('value', $._parameter_target),
          optional(seq(',', field('index', $._parameter_target))),
          field('kind', choice('in', 'of', 'from')),
          field('iterable', $._expression),
        ),
        // `for [1..n]` repeats without a loop variable.
        field('iterable', $.range),
      ),
      repeat(choice(
        seq('when', field('guard', $._expression)),
        seq('by', field('step', $._expression)),
      )),
    ),

    while_expression: $ => prec.right(seq(
      choice('while', 'until'),
      field('condition', $._expression),
      optional(seq('when', field('guard', $._expression))),
      $._body,
    )),

    loop_expression: $ => seq('loop', field('body', $.block)),

    try_expression: $ => prec.right(seq(
      'try',
      field('body', choice($.block, $._simple_statement)),
      optional($.catch_clause),
      optional($.finally_clause),
    )),

    catch_clause: $ => prec.right(seq(
      'catch',
      optional(field('parameter', $._parameter_target)),
      optional(field('body', choice($.block, seq('then', $._simple_statement)))),
    )),

    finally_clause: $ => seq('finally', field('body', $.block)),

    comment: _ => token(choice(
      /#[^\n]*/,
      /###[^#]([^#]|#[^#]|##[^#])*###/,
    )),
  },
});
