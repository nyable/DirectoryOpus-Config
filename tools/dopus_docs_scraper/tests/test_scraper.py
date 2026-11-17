import sys
import unittest
from pathlib import Path

SCRAPER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRAPER_DIR))

import scrape  # noqa: E402


class PagePathTests(unittest.TestCase):
    def test_normal_page_id(self):
        self.assertEqual(
            scrape.page_output_path("reference:command_reference:internal_commands:copy"),
            "manual/reference/command_reference/internal_commands/copy.md",
        )

    def test_rejects_parent_traversal(self):
        with self.assertRaises(ValueError):
            scrape.page_output_path("../../outside")

    def test_rejects_absolute_and_windows_paths(self):
        for value in ("/etc/passwd", r"C:\Windows\win.ini", "C:/Windows/win.ini"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                scrape.page_output_path(value)

    def test_rejects_empty_segments(self):
        with self.assertRaises(ValueError):
            scrape.page_output_path("a::b")


class TocTests(unittest.TestCase):
    def test_empty_toc(self):
        self.assertEqual(scrape.build_toc_tree([]), [])

    def test_level_zero_does_not_pop_root_sentinel(self):
        roots = scrape.build_toc_tree([(0, "a", "A"), (1, "b", "B"), (0, "c", "C")])
        self.assertEqual([node.page for node in roots], ["a", "c"])
        self.assertEqual([node.page for node in roots[0].children], ["b"])


class SummaryLinkTests(unittest.TestCase):
    def test_rewrites_object_links(self):
        text = "**[AboutData](../scripting_objects/aboutdata.md)**"
        self.assertEqual(
            scrape.rewrite_summary_links(text),
            "**[AboutData](../manual/reference/scripting_reference/scripting_objects/aboutdata.md)**",
        )

    def test_preserves_anchor(self):
        text = "**[Foo](../scripting_objects/foo.md#bar)**"
        self.assertIn(
            "../manual/reference/scripting_reference/scripting_objects/foo.md#bar",
            scrape.rewrite_summary_links(text),
        )


class TrackedDocsTests(unittest.TestCase):
    def test_committed_docs_have_no_broken_local_links(self):
        self.assertEqual(scrape.validate_tracked(), 0)


if __name__ == "__main__":
    unittest.main()
