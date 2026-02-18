import { computed, ref } from "vue"
import type { ConversionError, ConversionResult } from "../types/index.ts"
import { DEFAULT_QUALITY } from "../types/index.ts"
import type { FileEntry } from "../utils/avif-converter.ts"
import { convertImageBatch, isSupportedImageType } from "../utils/avif-converter.ts"
import { extractRelativePath } from "../utils/folder-handler.ts"
import { convertWithWorkers } from "../utils/worker-pool.ts"
import { createZipFromResults, downloadBlob } from "../utils/zip-creator.ts"

function isWorkerAvailable(): boolean {
	return typeof Worker !== "undefined"
}

export function useImageConverter() {
	const quality = ref(DEFAULT_QUALITY)
	const isConverting = ref(false)
	const results = ref<ConversionResult[]>([])
	const errors = ref<ConversionError[]>([])
	const currentFileName = ref("")
	const progress = ref({ completed: 0, total: 0 })

	const hasResults = computed(() => results.value.length > 0 || errors.value.length > 0)

	async function convertFiles(files: File[]): Promise<void> {
		const validEntries: FileEntry[] = []

		for (const file of files) {
			if (isSupportedImageType(file.type)) {
				validEntries.push({
					file,
					relativePath: extractRelativePath(file),
				})
			} else {
				errors.value = [
					...errors.value,
					{ originalName: file.name, message: `未対応の形式: ${file.type || "不明"}` },
				]
			}
		}

		if (validEntries.length === 0) return

		isConverting.value = true
		progress.value = { completed: 0, total: validEntries.length }

		const onProgress = (completed: number, total: number, fileName: string) => {
			progress.value = { completed, total }
			currentFileName.value = fileName
		}

		const convertFn = isWorkerAvailable() ? convertWithWorkers : convertImageBatch

		const batch = await convertFn(validEntries, { quality: quality.value }, onProgress)

		results.value = [...results.value, ...batch.results]
		errors.value = [...errors.value, ...batch.errors]

		isConverting.value = false
		currentFileName.value = ""
	}

	function downloadResult(result: ConversionResult): void {
		downloadBlob(result.avifBlob, result.avifFileName)
	}

	async function downloadAllAsZip(): Promise<void> {
		if (results.value.length === 0) return
		const zipBlob = await createZipFromResults(results.value)
		downloadBlob(zipBlob, "avif-images.zip")
	}

	function clearResults(): void {
		results.value = []
		errors.value = []
	}

	return {
		quality,
		isConverting,
		results,
		errors,
		currentFileName,
		progress,
		hasResults,
		convertFiles,
		downloadResult,
		downloadAllAsZip,
		clearResults,
	}
}
