# Body shape corpus (spec 033)

Each `<case>.blocknote.json` is a page body as the current editor stores it;
`<case>.plate.json` is the same page in the new shape, written by hand from
`specs/033-plate-editor/data-model.md`, not produced by the converter it
checks. `blockshape_test.go` converts one into the other and back, and
`blockshape_readers_test.go` runs every server reader on both and requires the
same output (SC-005). A new block type or field gets a case here first.
