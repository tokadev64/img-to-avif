/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert"
import * as fc from "npm:fast-check"
import { clampQuality, isSupportedImageType, toAvifFileName } from "../src/utils/avif-converter.ts"

Deno.test("isSupportedImageType", async (t: Deno.TestContext) => {
	await t.step("JPEG is supported", () => {
		assertEquals(isSupportedImageType("image/jpeg"), true)
	})

	await t.step("PNG is supported", () => {
		assertEquals(isSupportedImageType("image/png"), true)
	})

	await t.step("WebP is supported", () => {
		assertEquals(isSupportedImageType("image/webp"), true)
	})

	await t.step("BMP is supported", () => {
		assertEquals(isSupportedImageType("image/bmp"), true)
	})

	await t.step("GIF is supported", () => {
		assertEquals(isSupportedImageType("image/gif"), true)
	})

	await t.step("AVIF is not supported (input)", () => {
		assertEquals(isSupportedImageType("image/avif"), false)
	})

	await t.step("text/plain is not supported", () => {
		assertEquals(isSupportedImageType("text/plain"), false)
	})

	await t.step("empty string is not supported", () => {
		assertEquals(isSupportedImageType(""), false)
	})
})

Deno.test("toAvifFileName", async (t: Deno.TestContext) => {
	await t.step("converts .jpg to .avif", () => {
		assertEquals(toAvifFileName("photo.jpg"), "photo.avif")
	})

	await t.step("converts .jpeg to .avif", () => {
		assertEquals(toAvifFileName("photo.jpeg"), "photo.avif")
	})

	await t.step("converts .png to .avif", () => {
		assertEquals(toAvifFileName("screenshot.png"), "screenshot.avif")
	})

	await t.step("converts .webp to .avif", () => {
		assertEquals(toAvifFileName("image.webp"), "image.avif")
	})

	await t.step("handles file without extension", () => {
		assertEquals(toAvifFileName("noextension"), "noextension.avif")
	})

	await t.step("handles file with multiple dots", () => {
		assertEquals(toAvifFileName("my.photo.file.jpg"), "my.photo.file.avif")
	})

	await t.step("handles dotfile", () => {
		assertEquals(toAvifFileName(".hidden"), ".hidden.avif")
	})
})

Deno.test("clampQuality", async (t: Deno.TestContext) => {
	await t.step("returns same value for valid quality", () => {
		assertEquals(clampQuality(0.5), 0.5)
	})

	await t.step("clamps negative to 0", () => {
		assertEquals(clampQuality(-0.5), 0)
	})

	await t.step("clamps over 1 to 1", () => {
		assertEquals(clampQuality(1.5), 1)
	})

	await t.step("boundary: 0 is valid", () => {
		assertEquals(clampQuality(0), 0)
	})

	await t.step("boundary: 1 is valid", () => {
		assertEquals(clampQuality(1), 1)
	})
})

Deno.test("clampQuality PBT: output always in [0, 1]", () => {
	fc.assert(
		fc.property(fc.double({ min: -100, max: 100, noNaN: true }), (quality: number) => {
			const result = clampQuality(quality)
			return result >= 0 && result <= 1
		}),
	)
})

Deno.test("clampQuality PBT: idempotent", () => {
	fc.assert(
		fc.property(fc.double({ min: -100, max: 100, noNaN: true }), (quality: number) => {
			const once = clampQuality(quality)
			const twice = clampQuality(once)
			return once === twice
		}),
	)
})

Deno.test("toAvifFileName PBT: always ends with .avif", () => {
	fc.assert(
		fc.property(
			fc.string({ minLength: 1 }).filter((s: string) => !s.includes("/") && !s.includes("\0")),
			(name: string) => {
				const result = toAvifFileName(name)
				return result.endsWith(".avif")
			},
		),
	)
})
