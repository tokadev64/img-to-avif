/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert"
import * as fc from "npm:fast-check"
import { extractRelativePath, toAvifPath } from "../src/utils/folder-handler.ts"

Deno.test("toAvifPath", async (t: Deno.TestContext) => {
	await t.step("simple filename", () => {
		assertEquals(toAvifPath("cat.jpg"), "cat.avif")
	})

	await t.step("single directory", () => {
		assertEquals(toAvifPath("photos/cat.jpg"), "photos/cat.avif")
	})

	await t.step("nested directories", () => {
		assertEquals(toAvifPath("photos/2024/summer/cat.jpg"), "photos/2024/summer/cat.avif")
	})

	await t.step("preserves directory names", () => {
		assertEquals(toAvifPath("My Photos/vacation/img.png"), "My Photos/vacation/img.avif")
	})

	await t.step("file without extension", () => {
		assertEquals(toAvifPath("dir/noext"), "dir/noext.avif")
	})

	await t.step("multiple dots in filename", () => {
		assertEquals(toAvifPath("dir/my.photo.file.jpg"), "dir/my.photo.file.avif")
	})
})

Deno.test("extractRelativePath", async (t: Deno.TestContext) => {
	await t.step("returns name when no webkitRelativePath", () => {
		const file = new File([""], "test.jpg", { type: "image/jpeg" })
		assertEquals(extractRelativePath(file), "test.jpg")
	})

	await t.step("returns webkitRelativePath when available", () => {
		const file = new File([""], "cat.jpg", { type: "image/jpeg" })
		Object.defineProperty(file, "webkitRelativePath", {
			value: "photos/cat.jpg",
			writable: false,
		})
		assertEquals(extractRelativePath(file), "photos/cat.jpg")
	})

	await t.step("returns name when webkitRelativePath is empty", () => {
		const file = new File([""], "test.jpg", { type: "image/jpeg" })
		Object.defineProperty(file, "webkitRelativePath", {
			value: "",
			writable: false,
		})
		assertEquals(extractRelativePath(file), "test.jpg")
	})
})

Deno.test("toAvifPath PBT: always ends with .avif", () => {
	fc.assert(
		fc.property(
			fc.array(
				fc
					.string({ minLength: 1, maxLength: 10 })
					.filter((s: string) => /^[a-zA-Z0-9._-]+$/.test(s)),
				{ minLength: 1, maxLength: 5 },
			),
			(parts: string[]) => {
				const path = parts.join("/")
				const result = toAvifPath(path)
				return result.endsWith(".avif")
			},
		),
	)
})

Deno.test("toAvifPath PBT: preserves directory structure", () => {
	fc.assert(
		fc.property(
			fc.array(
				fc
					.string({ minLength: 1, maxLength: 10 })
					.filter((s: string) => /^[a-zA-Z0-9_-]+$/.test(s)),
				{ minLength: 2, maxLength: 5 },
			),
			(parts: string[]) => {
				const dirParts = parts.slice(0, -1)
				const fileName = `${parts[parts.length - 1]}.jpg`
				const path = [...dirParts, fileName].join("/")
				const result = toAvifPath(path)
				const resultDirParts = result.split("/").slice(0, -1)
				return JSON.stringify(resultDirParts) === JSON.stringify(dirParts)
			},
		),
	)
})
