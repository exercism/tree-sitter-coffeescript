package tree_sitter_coffeescript_test

import (
	"testing"

	tree_sitter "github.com/tree-sitter/go-tree-sitter"
	tree_sitter_coffeescript "github.com/exercism/tree-sitter-coffeescript/bindings/go"
)

func TestCanLoadGrammar(t *testing.T) {
	language := tree_sitter.NewLanguage(tree_sitter_coffeescript.Language())
	if language == nil {
		t.Errorf("Error loading CoffeeScript grammar")
	}
}
