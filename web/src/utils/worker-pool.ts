import type {
	BatchConversionResult,
	ConversionOptions,
	ConversionResult,
	ProgressCallback,
} from "../types/index.ts"
import { DEFAULT_QUALITY } from "../types/index.ts"
import type { FileEntry } from "./avif-converter.ts"
import { clampQuality, toAvifFileName } from "./avif-converter.ts"
import { toAvifPath } from "./folder-handler.ts"

interface WorkerTask {
	id: number
	file: File
	relativePath?: string
	resolve: (result: ConversionResult) => void
	reject: (error: Error) => void
}

export function getPoolSize(): number {
	const cores = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency ?? 4) : 4
	return Math.max(1, Math.min(cores - 1, 8))
}

export class WorkerPool {
	private workers: Worker[] = []
	private taskQueue: WorkerTask[] = []
	private activeTaskMap = new Map<number, WorkerTask>()
	private quality: number
	nextTaskId = 0

	constructor(poolSize: number, quality: number) {
		this.quality = clampQuality(quality)

		for (let i = 0; i < poolSize; i++) {
			const worker = new Worker(new URL("../workers/avif-converter.worker.ts", import.meta.url), {
				type: "module",
			})

			worker.onmessage = (e: MessageEvent) => {
				const { id, success, blob, error } = e.data
				const task = this.activeTaskMap.get(id)
				if (!task) return

				this.activeTaskMap.delete(id)

				if (success && blob) {
					const avifFileName = toAvifFileName(task.file.name)
					const avifPath = task.relativePath ? toAvifPath(task.relativePath) : avifFileName

					task.resolve({
						originalName: task.file.name,
						avifBlob: blob,
						avifFileName,
						avifPath,
						originalSize: task.file.size,
						convertedSize: blob.size,
					})
				} else {
					task.reject(new Error(error ?? "Unknown worker error"))
				}

				this.processNextTask(worker)
			}

			this.workers.push(worker)
		}
	}

	private async processNextTask(worker: Worker): Promise<void> {
		const task = this.taskQueue.shift()
		if (!task) return

		this.activeTaskMap.set(task.id, task)

		try {
			const bitmap = await createImageBitmap(task.file)
			worker.postMessage(
				{
					id: task.id,
					imageData: bitmap,
					quality: this.quality,
					fileName: task.file.name,
					relativePath: task.relativePath,
				},
				[bitmap],
			)
		} catch (error) {
			this.activeTaskMap.delete(task.id)
			task.reject(error instanceof Error ? error : new Error(String(error)))
			this.processNextTask(worker)
		}
	}

	submitTask(file: File, relativePath?: string): Promise<ConversionResult> {
		return new Promise((resolve, reject) => {
			const task: WorkerTask = {
				id: this.nextTaskId++,
				file,
				relativePath,
				resolve,
				reject,
			}
			this.taskQueue.push(task)
		})
	}

	start(): void {
		for (const worker of this.workers) {
			this.processNextTask(worker)
		}
	}

	terminate(): void {
		for (const worker of this.workers) {
			worker.terminate()
		}
		this.workers = []
		this.activeTaskMap.clear()
		this.taskQueue = []
	}
}

export async function convertWithWorkers(
	entries: readonly FileEntry[],
	options: Partial<ConversionOptions> = {},
	onProgress?: ProgressCallback,
): Promise<BatchConversionResult> {
	const quality = clampQuality(options.quality ?? DEFAULT_QUALITY)
	const poolSize = getPoolSize()
	const pool = new WorkerPool(poolSize, quality)

	const results: ConversionResult[] = []
	const errors: { originalName: string; message: string }[] = []
	const total = entries.length
	let completed = 0

	const promises = entries.map(({ file, relativePath }) =>
		pool
			.submitTask(file, relativePath)
			.then((result) => {
				results.push(result)
				completed++
				onProgress?.(completed, total, file.name)
			})
			.catch((error) => {
				errors.push({
					originalName: file.name,
					message: error instanceof Error ? error.message : String(error),
				})
				completed++
				onProgress?.(completed, total, file.name)
			}),
	)

	pool.start()
	await Promise.all(promises)
	pool.terminate()

	return { results, errors, totalFiles: total }
}
