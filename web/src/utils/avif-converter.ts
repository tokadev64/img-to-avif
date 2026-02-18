import {
	type BatchConversionResult,
	type ConversionOptions,
	type ConversionResult,
	DEFAULT_QUALITY,
	type ProgressCallback,
	SUPPORTED_IMAGE_TYPES,
	type SupportedImageType,
} from "../types/index.ts"
import { toAvifPath } from "./folder-handler.ts"

export function isSupportedImageType(type: string): type is SupportedImageType {
	return (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(type)
}

export function toAvifFileName(originalName: string): string {
	const lastDot = originalName.lastIndexOf(".")
	const baseName = lastDot > 0 ? originalName.slice(0, lastDot) : originalName
	return `${baseName}.avif`
}

export function clampQuality(quality: number): number {
	return Math.max(0, Math.min(1, quality))
}

export async function convertToAvif(
	file: File,
	options: Partial<ConversionOptions> = {},
	relativePath?: string,
): Promise<ConversionResult> {
	const quality = clampQuality(options.quality ?? DEFAULT_QUALITY)

	if (!isSupportedImageType(file.type)) {
		throw new Error(`Unsupported image type: ${file.type}`)
	}

	const bitmap = await createImageBitmap(file)

	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
	const ctx = canvas.getContext("2d")
	if (!ctx) {
		bitmap.close()
		throw new Error("Failed to get 2d context from OffscreenCanvas")
	}

	ctx.drawImage(bitmap, 0, 0)
	bitmap.close()

	const avifBlob = await canvas.convertToBlob({
		type: "image/avif",
		quality,
	})

	const avifFileName = toAvifFileName(file.name)
	const avifPath = relativePath ? toAvifPath(relativePath) : avifFileName

	return {
		originalName: file.name,
		avifBlob,
		avifFileName,
		avifPath,
		originalSize: file.size,
		convertedSize: avifBlob.size,
	}
}

export interface FileEntry {
	readonly file: File
	readonly relativePath?: string
}

export async function convertImageBatch(
	entries: readonly FileEntry[],
	options: Partial<ConversionOptions> = {},
	onProgress?: ProgressCallback,
): Promise<BatchConversionResult> {
	const results: ConversionResult[] = []
	const errors: { originalName: string; message: string }[] = []
	const total = entries.length

	for (let i = 0; i < entries.length; i++) {
		const { file, relativePath } = entries[i]
		onProgress?.(i, total, file.name)

		try {
			const result = await convertToAvif(file, options, relativePath)
			results.push(result)
		} catch (error) {
			errors.push({
				originalName: file.name,
				message: error instanceof Error ? error.message : String(error),
			})
		}
	}

	onProgress?.(total, total, "")

	return { results, errors, totalFiles: total }
}

export function isAvifSupported(): boolean {
	if (typeof OffscreenCanvas === "undefined") return false

	try {
		const canvas = new OffscreenCanvas(1, 1)
		const ctx = canvas.getContext("2d")
		return ctx !== null
	} catch {
		return false
	}
}
