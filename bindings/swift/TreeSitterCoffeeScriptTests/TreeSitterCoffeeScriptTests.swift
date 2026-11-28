import XCTest
import SwiftTreeSitter
import TreeSitterCoffeeScript

final class TreeSitterCoffeeScriptTests: XCTestCase {
    func testCanLoadGrammar() throws {
        let parser = Parser()
        let language = Language(language: tree_sitter_coffeescript())
        XCTAssertNoThrow(try parser.setLanguage(language),
                         "Error loading CoffeeScript grammar")
    }
}
