import JSZip from "jszip"
import type { ConversionResult } from "../types/index.ts"

export interface ZipEntry {
	readonly path: string
	readonly blob: Blob
}

export function buildZipEntries(results: readonly ConversionResult[]): ZipEntry[] {
	return results.map((result) => ({
		path: result.avifPath,
		blob: result.avifBlob,
	}))
}

export async function createZipBlob(entries: readonly ZipEntry[]): Promise<Blob> {
	const zip = new JSZip()

	for (const entry of entries) {
		zip.file(entry.path, entry.blob)
	}

	return await zip.generateAsync({ type: "blob", compression: "STORE" })
}

export async function createZipFromResults(results: readonly ConversionResult[]): Promise<Blob> {
	const entries = buildZipEntries(results)
	return await createZipBlob(entries)
}

export function downloadBlob(blob: Blob, fileName: string): void {
	const url = URL.createObjectURL(blob)
	const a = document.createElement("a")
	a.href = url
	a.download = fileName
	a.click()
	URL.revokeObjectURL(url)
}
