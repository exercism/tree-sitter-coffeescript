#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

enum TokenType {
  NEWLINE,
  INDENT,
  DEDENT,
  CALL_SPACE,
  STRING_CONTENT,
  HEREDOC_CONTENT,
  HEREGEX_CONTENT,
  INTERPOLATION_START,
  ERROR_SENTINEL,
};

typedef struct {
  Array(uint16_t) indents;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline bool is_identifier_start(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$' || c >= 0x80;
}

static inline bool is_identifier_char(int32_t c) {
  return is_identifier_start(c) || (c >= '0' && c <= '9');
}

static inline bool is_space(int32_t c) {
  return c == ' ' || c == '\t' || c == '\r' || c == '\f';
}

// Reads a word into `buffer` (truncated to its size) and returns its length.
static unsigned read_word(TSLexer *lexer, char *buffer, unsigned size) {
  unsigned length = 0;
  while (is_identifier_char(lexer->lookahead)) {
    if (length + 1 < size) buffer[length] = (char)lexer->lookahead;
    length++;
    advance(lexer);
  }
  buffer[length + 1 < size ? length : size - 1] = '\0';
  return length;
}

static bool word_in(const char *word, const char *const *list) {
  for (; *list; list++) {
    if (strcmp(word, *list) == 0) return true;
  }
  return false;
}

// Words that follow an expression without starting its first argument, as in
// `x for x in xs when ok x` or `a is b`.
static const char *const NOT_ARGUMENT_WORDS[] = {
  "if", "unless", "then", "else", "and", "or", "is", "isnt", "not", "in", "of",
  "instanceof", "for", "own", "when", "by", "while", "until", "loop", "extends",
  "catch", "finally", "return", "break", "continue", "from", NULL,
};

// Words that continue the expression on the line above, so the line break
// before them doesn't end a statement.
static const char *const CONTINUATION_WORDS[] = {
  "else", "when", "catch", "finally", "then", NULL,
};

static bool scan_string_content(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  enum TokenType type = valid_symbols[STRING_CONTENT]    ? STRING_CONTENT
                        : valid_symbols[HEREDOC_CONTENT] ? HEREDOC_CONTENT
                                                         : HEREGEX_CONTENT;
  bool has_content = false;

  if (lexer->lookahead == '#') {
    advance(lexer);
    if (lexer->lookahead == '{' && valid_symbols[INTERPOLATION_START]) {
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = INTERPOLATION_START;
      return true;
    }
    has_content = true;
  }

  for (;;) {
    lexer->mark_end(lexer);
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer)) break;

    if (c == '\\') {
      if (type == STRING_CONTENT) break;  // escape_sequence is its own node
      advance(lexer);
      if (!lexer->eof(lexer)) advance(lexer);
      has_content = true;
      continue;
    }

    if (c == '#') {
      advance(lexer);
      if (lexer->lookahead == '{') break;
      has_content = true;
      continue;
    }

    if (type == STRING_CONTENT && c == '"') break;

    if (type == HEREDOC_CONTENT && c == '"') {
      advance(lexer);
      if (lexer->lookahead == '"') {
        advance(lexer);
        if (lexer->lookahead == '"') break;
      }
      has_content = true;
      continue;
    }

    if (type == HEREGEX_CONTENT && c == '/') {
      advance(lexer);
      if (lexer->lookahead == '/') {
        advance(lexer);
        if (lexer->lookahead == '/') break;
      }
      has_content = true;
      continue;
    }

    advance(lexer);
    has_content = true;
  }

  if (!has_content) return false;
  lexer->result_symbol = type;
  return true;
}

// Decides whether the text after a space starts the first argument of a call
// without brackets. `slice -3` and `map -> x` are calls, `a - 3` is not.
static bool starts_argument(TSLexer *lexer) {
  int32_t c = lexer->lookahead;

  if (is_identifier_start(c)) {
    char word[16];
    unsigned length = read_word(lexer, word, sizeof word);
    if (length >= sizeof word - 1) return true;
    if (word_in(word, NOT_ARGUMENT_WORDS)) return false;
    return true;
  }

  if (c >= '0' && c <= '9') return true;

  switch (c) {
    case '"':
    case '\'':
    case '@':
    case '[':
    case '(':
    case '{':
    case '~':
      return true;
    case '!':
      advance(lexer);
      return lexer->lookahead != '=';
    case '-':
    case '+': {
      int32_t sign = c;
      advance(lexer);
      c = lexer->lookahead;
      if (sign == '-' && c == '>') return true;
      if (c == sign || c == '=' || is_space(c) || c == '\n') return false;
      return !lexer->eof(lexer);
    }
    case '/': {
      // `test /ab+/` passes a regex, and `x /2` divides: the regex has to
      // close on the same line.
      advance(lexer);
      c = lexer->lookahead;
      if (c == '=' || c == '/' || is_space(c) || c == '\n' || lexer->eof(lexer)) return false;
      bool in_class = false;
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
        c = lexer->lookahead;
        advance(lexer);
        if (c == '\\') {
          if (lexer->lookahead != '\n') advance(lexer);
        } else if (c == '[') {
          in_class = true;
        } else if (c == ']') {
          in_class = false;
        } else if (c == '/' && !in_class) {
          return true;
        }
      }
      return false;
    }
    case '.':
      advance(lexer);
      if (lexer->lookahead != '.') return false;
      advance(lexer);
      if (lexer->lookahead != '.') return false;
      advance(lexer);
      return !is_space(lexer->lookahead);
    default:
      return false;
  }
}

// Skips a `###` block comment, with the lexer just past the opening `###`.
static void skip_block_comment(TSLexer *lexer) {
  unsigned hashes = 0;
  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '#') {
      hashes++;
      advance(lexer);
      if (hashes == 3) return;
    } else {
      hashes = 0;
      advance(lexer);
    }
  }
}

// Skips a comment, with the lexer on its `#`. Returns false if the comment
// is a `###` block comment followed by code on the same line.
static void skip_comment(TSLexer *lexer) {
  advance(lexer);
  if (lexer->lookahead == '#') {
    advance(lexer);
    if (lexer->lookahead == '#') {
      advance(lexer);
      if (lexer->lookahead != '#') {
        skip_block_comment(lexer);
        return;
      }
    }
  }
  while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
}

typedef enum {
  NEXT_STARTS_STATEMENT,
  NEXT_IS_CLAUSE,
  NEXT_CONTINUES,
  NEXT_IS_CHAIN,
} NextLine;

// Looks at the start of the next line of code.
static NextLine classify_next_line(TSLexer *lexer) {
  int32_t c = lexer->lookahead;
  switch (c) {
    case ',':
    case ')':
    case ']':
    case '}':
      return NEXT_CONTINUES;
    case '.':
      advance(lexer);
      return lexer->lookahead == '.' ? NEXT_STARTS_STATEMENT : NEXT_IS_CHAIN;
    case '?':
      advance(lexer);
      return (lexer->lookahead == '.' || lexer->lookahead == ':') ? NEXT_IS_CHAIN
                                                                  : NEXT_STARTS_STATEMENT;
    case ':':
      advance(lexer);
      return lexer->lookahead == ':' ? NEXT_IS_CHAIN : NEXT_STARTS_STATEMENT;
    default:
      break;
  }
  if (is_identifier_start(c)) {
    char word[16];
    read_word(lexer, word, sizeof word);
    if (word_in(word, CONTINUATION_WORDS)) return NEXT_IS_CLAUSE;
  }
  return NEXT_STARTS_STATEMENT;
}

static bool scan(Scanner *scanner, TSLexer *lexer, const bool *valid_symbols) {
  if (valid_symbols[ERROR_SENTINEL]) return false;

  if (valid_symbols[STRING_CONTENT] || valid_symbols[HEREDOC_CONTENT] ||
      valid_symbols[HEREGEX_CONTENT]) {
    return scan_string_content(scanner, lexer, valid_symbols);
  }

  if (!valid_symbols[NEWLINE] && !valid_symbols[INDENT] && !valid_symbols[DEDENT] &&
      !valid_symbols[CALL_SPACE]) {
    return false;
  }

  // Every token below is zero-width: the lexer reads ahead to decide, and the
  // whitespace and comments stay for the parser's extras.
  lexer->mark_end(lexer);

  bool saw_space = false;
  while (is_space(lexer->lookahead)) {
    saw_space = true;
    advance(lexer);
  }

  if (valid_symbols[CALL_SPACE] && saw_space && lexer->lookahead != '\n' &&
      lexer->lookahead != '#' && !lexer->eof(lexer)) {
    if (starts_argument(lexer)) {
      lexer->result_symbol = CALL_SPACE;
      return true;
    }
    return false;
  }

  if (!valid_symbols[NEWLINE] && !valid_symbols[INDENT] && !valid_symbols[DEDENT]) return false;

  // A closing bracket ends any block opened inside the brackets, as in
  // `map((c) =>` with an indented body that ends `c)`.
  if (valid_symbols[DEDENT] && scanner->indents.size > 0 &&
      (lexer->lookahead == ')' || lexer->lookahead == ']' || lexer->lookahead == '}')) {
    array_pop(&scanner->indents);
    lexer->result_symbol = DEDENT;
    return true;
  }

  if (lexer->lookahead == '#') skip_comment(lexer);

  bool found_end_of_line = false;
  uint32_t indent = 0;
  for (;;) {
    if (lexer->eof(lexer)) {
      found_end_of_line = true;
      indent = 0;
      break;
    }
    if (lexer->lookahead == '\n') {
      found_end_of_line = true;
      indent = 0;
      advance(lexer);
    } else if (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      indent++;
      advance(lexer);
    } else if (lexer->lookahead == '\r' || lexer->lookahead == '\f') {
      advance(lexer);
    } else if (lexer->lookahead == '#' && found_end_of_line) {
      skip_comment(lexer);
    } else {
      break;
    }
  }

  if (!found_end_of_line) return false;

  uint16_t current = scanner->indents.size > 0 ? *array_back(&scanner->indents) : 0;

  if (lexer->eof(lexer)) {
    if (valid_symbols[DEDENT] && scanner->indents.size > 0) {
      array_pop(&scanner->indents);
      lexer->result_symbol = DEDENT;
      return true;
    }
    if (valid_symbols[NEWLINE]) {
      lexer->result_symbol = NEWLINE;
      return true;
    }
    return false;
  }

  if (indent < current && valid_symbols[DEDENT]) {
    array_pop(&scanner->indents);
    lexer->result_symbol = DEDENT;
    return true;
  }

  NextLine next = classify_next_line(lexer);

  // A deeper line opens a block, as in `switch x` followed by `when` lines.
  if (indent > current && valid_symbols[INDENT] &&
      (next == NEXT_STARTS_STATEMENT || next == NEXT_IS_CLAUSE)) {
    array_push(&scanner->indents, (uint16_t)indent);
    lexer->result_symbol = INDENT;
    return true;
  }

  if (next == NEXT_STARTS_STATEMENT && valid_symbols[NEWLINE]) {
    lexer->result_symbol = NEWLINE;
    return true;
  }

  return false;
}

void *tree_sitter_coffeescript_external_scanner_create(void) {
  Scanner *scanner = ts_calloc(1, sizeof(Scanner));
  array_init(&scanner->indents);
  return scanner;
}

void tree_sitter_coffeescript_external_scanner_destroy(void *payload) {
  Scanner *scanner = (Scanner *)payload;
  array_delete(&scanner->indents);
  ts_free(scanner);
}

unsigned tree_sitter_coffeescript_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  unsigned size = 0;
  for (uint32_t i = 0; i < scanner->indents.size; i++) {
    if (size + 2 > TREE_SITTER_SERIALIZATION_BUFFER_SIZE) break;
    uint16_t value = scanner->indents.contents[i];
    buffer[size++] = (char)(value & 0xff);
    buffer[size++] = (char)(value >> 8);
  }
  return size;
}

void tree_sitter_coffeescript_external_scanner_deserialize(void *payload, const char *buffer,
                                                         unsigned length) {
  Scanner *scanner = (Scanner *)payload;
  array_clear(&scanner->indents);
  for (unsigned i = 0; i + 1 < length; i += 2) {
    uint16_t value = (uint8_t)buffer[i] | ((uint16_t)(uint8_t)buffer[i + 1] << 8);
    array_push(&scanner->indents, value);
  }
}

bool tree_sitter_coffeescript_external_scanner_scan(void *payload, TSLexer *lexer,
                                                   const bool *valid_symbols) {
  return scan((Scanner *)payload, lexer, valid_symbols);
}
