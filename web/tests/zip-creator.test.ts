/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert"
import * as fc from "npm:fast-check"
import JSZip from "npm:jszip"
import type { ConversionResult } from "../src/types/index.ts"
import { buildZipEntries, createZipBlob } from "../src/utils/zip-creator.ts"

function makeResult(name: string, size: number = 100): ConversionResult {
	const blob = new Blob(["x".repeat(size)], { type: "image/avif" })
	const avifFileName = name.replace(/\.[^.]+$/, ".avif")
	return {
		originalName: name,
		avifBlob: blob,
		avifFileName,
		avifPath: avifFileName,
		originalSize: size * 2,
		convertedSize: size,
	}
}

Deno.test("buildZipEntries", async (t: Deno.TestContext) => {
	await t.step("maps results to zip entries", () => {
		const results = [makeResult("a.jpg"), makeResult("b.png")]
		const entries = buildZipEntries(results)

		assertEquals(entries.length, 2)
		assertEquals(entries[0].path, "a.avif")
		assertEquals(entries[1].path, "b.avif")
	})

	await t.step("empty results produce empty entries", () => {
		const entries = buildZipEntries([])
		assertEquals(entries.length, 0)
	})
})

Deno.test("createZipBlob", async (t: Deno.TestContext) => {
	await t.step("creates a valid ZIP blob", async () => {
		const entries = [{ path: "test.avif", blob: new Blob(["test"], { type: "image/avif" }) }]
		const zipBlob = await createZipBlob(entries)

		assertEquals(zipBlob instanceof Blob, true)
		assertEquals(zipBlob.size > 0, true)

		const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer())
		const files = Object.keys(zip.files)
		assertEquals(files.includes("test.avif"), true)
	})

	await t.step("preserves file content in ZIP", async () => {
		const content = "hello avif content"
		const entries = [{ path: "photo.avif", blob: new Blob([content]) }]
		const zipBlob = await createZipBlob(entries)
		const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer())
		const extracted = await zip.file("photo.avif")?.async("string")
		assertEquals(extracted, content)
	})

	await t.step("handles multiple files", async () => {
		const entries = [
			{ path: "a.avif", blob: new Blob(["aaa"]) },
			{ path: "b.avif", blob: new Blob(["bbb"]) },
			{ path: "c.avif", blob: new Blob(["ccc"]) },
		]
		const zipBlob = await createZipBlob(entries)
		const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer())
		const files = Object.keys(zip.files)
		assertEquals(files.length, 3)
	})

	await t.step("empty entries produce valid empty ZIP", async () => {
		const zipBlob = await createZipBlob([])
		assertEquals(zipBlob instanceof Blob, true)
		assertEquals(zipBlob.size > 0, true)

		const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer())
		assertEquals(Object.keys(zip.files).length, 0)
	})
})

Deno.test("createZipBlob PBT: file count matches entry count", async () => {
	await fc.assert(
		fc.asyncProperty(
			fc.array(
				fc.record({
					name: fc
						.string({ minLength: 1, maxLength: 20 })
						.filter((s: string) => /^[a-zA-Z0-9_-]+$/.test(s)),
				}),
				{ minLength: 0, maxLength: 10 },
			),
			async (items) => {
				const uniqueNames = [...new Set(items.map((i) => i.name))]
				const entries = uniqueNames.map((name) => ({
					path: `${name}.avif`,
					blob: new Blob(["data"]),
				}))
				const zipBlob = await createZipBlob(entries)
				const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer())
				return Object.keys(zip.files).length === entries.length
			},
		),
	)
})
