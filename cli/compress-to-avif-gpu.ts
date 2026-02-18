#!/usr/bin/env -S deno run --allow-read --allow-write --allow-run

import { ensureDir } from "@std/fs/ensure-dir"
import { walk } from "@std/fs/walk"
import { basename, dirname, extname, join } from "@std/path"

const OUTPUT_BASE_DIR = "/mnt/d/pictures/avif"
const COMPRESSION_QUALITY = 85
const SUPPORTED_FORMATS = [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff", ".tif"]

// 並列処理の設定
const MAX_CONCURRENT = 8 // 最大同時実行数
const _BATCH_SIZE = 5 // バッチサイズ
const CPU_USAGE_LIMIT = 80 // CPU使用率上限（%）
const TEMP_CHECK_INTERVAL = 10 // 温度チェック間隔（処理数）

// GPUアクセラレーションの設定
let GPU_TYPE = "auto" // "auto", "intel", "nvidia", "amd", "none"
const USE_GPU = true

interface ConversionResult {
	source: string
	destination: string
	success: boolean
	error?: string
}

// GPU自動検出機能
async function detectGPUType(): Promise<string> {
	// NVIDIA GPU確認
	try {
		const nvidiaCheck = new Deno.Command("nvidia-smi", { args: ["-L"] })
		const result = await nvidiaCheck.output()
		if (result.code === 0) {
			console.log("NVIDIA GPU detected")
			return "nvidia"
		}
	} catch {}

	// Intel GPU確認（QSVサポート）
	try {
		const intelCheck = new Deno.Command("ffmpeg", {
			args: ["-hide_banner", "-encoders"],
		})
		const { stdout } = await intelCheck.output()
		const output = new TextDecoder().decode(stdout)
		if (output.includes("av1_qsv")) {
			console.log("Intel GPU with QSV support detected")
			return "intel"
		}
	} catch {}

	console.log("No supported GPU detected")
	return "none"
}

// CPU使用率監視機能
async function getCPUUsage(): Promise<number> {
	try {
		if (Deno.build.os === "linux") {
			// Linuxの場合
			const command = new Deno.Command("cat", { args: ["/proc/loadavg"] })
			const { stdout } = await command.output()
			const loadavg = new TextDecoder().decode(stdout).trim().split(" ")
			const load1min = parseFloat(loadavg[0])
			const cpuCores = navigator.hardwareConcurrency || 4
			return Math.min((load1min / cpuCores) * 100, 100)
		} else if (Deno.build.os === "windows") {
			// WSL/Windowsの場合
			const command = new Deno.Command("wmic", {
				args: ["cpu", "get", "loadpercentage", "/value"],
			})
			const { stdout } = await command.output()
			const output = new TextDecoder().decode(stdout)
			const match = output.match(/LoadPercentage=(\d+)/)
			return match ? parseInt(match[1]) : 50
		}
	} catch {}
	return 50 // デフォルト値
}

// 動的並列数制御クラス
class AdaptiveSemaphore {
	private permits: number
	private maxPermits: number
	private tasks: Array<() => void> = []
	private processedCount = 0

	constructor(initialPermits: number, maxPermits: number) {
		this.permits = initialPermits
		this.maxPermits = maxPermits
	}

	async acquire(): Promise<void> {
		return new Promise((resolve) => {
			if (this.permits > 0) {
				this.permits--
				resolve()
			} else {
				this.tasks.push(resolve)
			}
		})
	}

	release(): void {
		this.permits++
		this.processedCount++

		// 定期的にCPU使用率をチェックして並列数を調整
		if (this.processedCount % TEMP_CHECK_INTERVAL === 0) {
			this.adjustConcurrency().catch(() => {
				// 調整に失敗してもログ出力は続ける
			})
		}

		if (this.tasks.length > 0) {
			const next = this.tasks.shift()
			if (!next) return
			this.permits--
			next()
		}
	}

	private async adjustConcurrency(): Promise<void> {
		const cpuUsage = await getCPUUsage()
		const cpuTemp = await getCPUTemperature()
		const currentConcurrency = this.maxPermits - this.permits + this.tasks.length

		// 温度が85度を超えた場合は大幅に並列数を減らす
		if (cpuTemp > 85 && currentConcurrency > 2) {
			this.maxPermits = Math.max(2, Math.floor(this.maxPermits * 0.5))
			console.log(`CPU temp ${cpuTemp}°C - drastically reducing concurrency to ${this.maxPermits}`)
		}
		// 温度が75度を超えた場合は並列数を減らす
		else if (cpuTemp > 75 && currentConcurrency > 3) {
			this.maxPermits = Math.max(3, Math.floor(this.maxPermits * 0.7))
			console.log(`CPU temp ${cpuTemp}°C - reducing concurrency to ${this.maxPermits}`)
		}
		// CPU使用率が高い場合、並列数を減らす
		else if (cpuUsage > CPU_USAGE_LIMIT && currentConcurrency > 2) {
			this.maxPermits = Math.max(2, Math.floor(this.maxPermits * 0.8))
			console.log(`CPU usage ${cpuUsage}% - reducing concurrency to ${this.maxPermits}`)
		}
		// CPU使用率と温度が低い場合、並列数を増やす
		else if (cpuUsage < CPU_USAGE_LIMIT * 0.6 && cpuTemp < 65 && this.maxPermits < MAX_CONCURRENT) {
			this.maxPermits = Math.min(MAX_CONCURRENT, Math.floor(this.maxPermits * 1.2))
			console.log(
				`CPU usage ${cpuUsage}%, temp ${cpuTemp}°C - increasing concurrency to ${this.maxPermits}`,
			)
		}
	}
}

// 従来のセマフォ実装（フォールバック用）
class Semaphore {
	private permits: number
	private tasks: Array<() => void> = []

	constructor(permits: number) {
		this.permits = permits
	}

	async acquire(): Promise<void> {
		return new Promise((resolve) => {
			if (this.permits > 0) {
				this.permits--
				resolve()
			} else {
				this.tasks.push(resolve)
			}
		})
	}

	release(): void {
		this.permits++
		if (this.tasks.length > 0) {
			const next = this.tasks.shift()
			if (!next) return
			this.permits--
			next()
		}
	}
}

async function isImageFile(path: string): Promise<boolean> {
	const ext = extname(path).toLowerCase()
	return SUPPORTED_FORMATS.includes(ext)
}

// CPU温度監視機能
async function getCPUTemperature(): Promise<number> {
	try {
		if (Deno.build.os === "linux") {
			// Linuxでのsensorsコマンド使用
			const command = new Deno.Command("sensors", {
				args: ["-u"],
				stdout: "piped",
				stderr: "null",
			})
			const { stdout } = await command.output()
			const output = new TextDecoder().decode(stdout)

			// CPU温度を抽出（複数のパターンに対応）
			const tempPatterns = [
				/Core \d+_input: ([\d.]+)/g,
				/temp\d+_input: ([\d.]+)/g,
				/CPU Temperature_input: ([\d.]+)/g,
			]

			let maxTemp = 0
			for (const pattern of tempPatterns) {
				let match: RegExpExecArray | null = pattern.exec(output)
				while (match !== null) {
					const temp = parseFloat(match[1])
					if (temp > maxTemp && temp < 150) {
						// 異常値を除外
						maxTemp = temp
					}
					match = pattern.exec(output)
				}
			}
			return maxTemp
		}
	} catch {}
	return 0 // 温度取得失敗時
}

// プロセス優先度を低く設定する関数
async function setLowPriority(): Promise<void> {
	try {
		if (Deno.build.os === "linux") {
			// Linuxでは nice値を設定
			const command = new Deno.Command("renice", {
				args: ["10", Deno.pid.toString()],
				stdout: "null",
				stderr: "null",
			})
			await command.output()
		}
	} catch {
		// エラーが発生しても処理を継続
	}
}

async function convertToAvifWithGPU(
	sourcePath: string,
	destPath: string,
	useVaapi: boolean = false,
): Promise<void> {
	// プロセス優先度を低く設定
	await setLowPriority()

	let args: string[] = []

	if (USE_GPU && GPU_TYPE === "intel") {
		if (useVaapi) {
			// Intel GPU (VAAPI) を使用したAV1エンコーディング
			args = [
				"-vaapi_device",
				"/dev/dri/renderD128",
				"-i",
				sourcePath,
				"-vf",
				"format=nv12,hwupload",
				"-c:v",
				"av1_vaapi",
				"-qp",
				String(Math.round((100 - COMPRESSION_QUALITY) * 0.51)), // Convert quality to QP
				"-b:v",
				"0",
				"-pix_fmt",
				"yuv420p10le",
				destPath,
			]
		} else {
			// Intel GPU (QSV) を使用したAV1エンコーディング
			args = [
				"-init_hw_device",
				"qsv=qsv:hw",
				"-filter_hw_device",
				"qsv",
				"-i",
				sourcePath,
				"-vf",
				"format=nv12,hwupload=extra_hw_frames=64",
				"-c:v",
				"av1_qsv",
				"-preset",
				"slower",
				"-global_quality",
				String(COMPRESSION_QUALITY),
				"-b:v",
				"0",
				"-pix_fmt",
				"yuv420p10le",
				destPath,
			]
		}
	} else if (USE_GPU && GPU_TYPE === "nvidia") {
		// NVIDIA GPU を使用したAV1エンコーディング
		args = [
			"-i",
			sourcePath,
			"-pix_fmt",
			"yuv420p",
			"-c:v",
			"av1_nvenc",
			"-preset",
			"p4",
			"-rc",
			"vbr",
			"-cq",
			String(Math.round((100 - COMPRESSION_QUALITY) * 0.51)),
			destPath,
		]
	} else if (USE_GPU && GPU_TYPE === "amd") {
		// AMD GPU を使用したAV1エンコーディング（RX 7000シリーズ以降）
		args = [
			"-i",
			sourcePath,
			"-c:v",
			"av1_amf",
			"-rc",
			"cqp",
			"-qp_i",
			String(100 - COMPRESSION_QUALITY),
			"-qp_p",
			String(100 - COMPRESSION_QUALITY),
			"-quality",
			"quality",
			"-pix_fmt",
			"yuv420p10le",
			destPath,
		]
	} else {
		// CPU (SVT-AV1) を使用
		args = [
			"-i",
			sourcePath,
			"-c:v",
			"libsvtav1",
			"-preset",
			"4",
			"-crf",
			String(100 - COMPRESSION_QUALITY),
			"-b:v",
			"0",
			"-pix_fmt",
			"yuv420p10le",
			"-svtav1-params",
			"tune=0:enable-overlays=1:scd=1:scm=0",
			destPath,
		]
	}

	const command = new Deno.Command("ffmpeg", {
		args: args,
	})

	const { code, stderr } = await command.output()

	if (code !== 0) {
		const error = new TextDecoder().decode(stderr)
		throw new Error(`FFmpeg conversion failed: ${error}`)
	}
}

async function convertToAvifWithAvifenc(sourcePath: string, destPath: string): Promise<void> {
	// 従来のavifencを使用（CPUのみ、高品質）
	const command = new Deno.Command("avifenc", {
		args: [
			"--min",
			"0",
			"--max",
			String(100 - COMPRESSION_QUALITY),
			"--yuv",
			"444",
			"--speed",
			"0",
			"-q",
			String(COMPRESSION_QUALITY),
			"--depth",
			"10",
			"--range",
			"full",
			sourcePath,
			destPath,
		],
	})

	const { code, stderr } = await command.output()

	if (code !== 0) {
		const error = new TextDecoder().decode(stderr)
		throw new Error(`avifenc conversion failed: ${error}`)
	}
}

async function processFile(
	filePath: string,
	gpuAvailable: boolean,
	verbose: boolean = true,
): Promise<ConversionResult> {
	try {
		const destDir = join(OUTPUT_BASE_DIR, dirname(filePath))
		const destFilename = `${basename(filePath, extname(filePath))}.avif`
		const destPath = join(destDir, destFilename)

		await ensureDir(destDir)

		if (verbose) {
			console.log(`Converting: ${filePath} -> ${destPath}`)
		}

		if (USE_GPU && GPU_TYPE !== "none" && gpuAvailable) {
			if (verbose) {
				console.log(`Using: ${GPU_TYPE.toUpperCase()} GPU`)
			}
			try {
				await convertToAvifWithGPU(filePath, destPath)
			} catch (gpuError) {
				// For Intel, try VAAPI as fallback before going to CPU
				if (GPU_TYPE === "intel") {
					try {
						console.log(`QSV failed, trying VAAPI...`)
						await convertToAvifWithGPU(filePath, destPath, true)
						return {
							source: filePath,
							destination: destPath,
							success: true,
						}
					} catch (vaapiError) {
						console.log(
							`VAAPI also failed, falling back to CPU: ${vaapiError instanceof Error ? vaapiError.message.split("\n")[0] : String(vaapiError)}`,
						)
					}
				} else {
					if (verbose) {
						console.log(
							`GPU encoding failed, falling back to CPU: ${gpuError instanceof Error ? gpuError.message.split("\n")[0] : String(gpuError)}`,
						)
					}
				}
				await convertToAvifWithAvifenc(filePath, destPath)
			}
		} else {
			if (verbose) {
				console.log(`Using: CPU`)
			}
			await convertToAvifWithAvifenc(filePath, destPath)
		}

		return {
			source: filePath,
			destination: destPath,
			success: true,
		}
	} catch (error) {
		return {
			source: filePath,
			destination: "",
			success: false,
			error: error instanceof Error ? error.message : String(error),
		}
	}
}

// 適応的並列処理用のラッパー関数
async function processFileWithSemaphoreAdaptive(
	filePath: string,
	gpuAvailable: boolean,
	semaphore: AdaptiveSemaphore,
	index: number,
	total: number,
): Promise<ConversionResult> {
	await semaphore.acquire()
	try {
		console.log(`[${index + 1}/${total}] Processing: ${basename(filePath)}`)
		return await processFile(filePath, gpuAvailable, false)
	} finally {
		semaphore.release()
	}
}

// 従来の並列処理用のラッパー関数（フォールバック用）
async function _processFileWithSemaphore(
	filePath: string,
	gpuAvailable: boolean,
	semaphore: Semaphore,
	index: number,
	total: number,
): Promise<ConversionResult> {
	await semaphore.acquire()
	try {
		console.log(`[${index + 1}/${total}] Processing: ${basename(filePath)}`)
		return await processFile(filePath, gpuAvailable, false)
	} finally {
		semaphore.release()
	}
}

async function processPath(inputPath: string, gpuAvailable: boolean): Promise<ConversionResult[]> {
	const results: ConversionResult[] = []
	const stats = await Deno.stat(inputPath)

	if (stats.isFile) {
		if (await isImageFile(inputPath)) {
			const result = await processFile(inputPath, gpuAvailable)
			results.push(result)
		} else {
			console.log(`Skipping non-image file: ${inputPath}`)
		}
	} else if (stats.isDirectory) {
		// まず全ての画像ファイルパスを収集
		const imagePaths: string[] = []
		for await (const entry of walk(inputPath, { includeDirs: false })) {
			if (await isImageFile(entry.path)) {
				imagePaths.push(entry.path)
			}
		}

		if (imagePaths.length === 0) {
			console.log("No image files found.")
			return results
		}

		console.log(
			`Found ${imagePaths.length} image files. Processing with up to ${MAX_CONCURRENT} concurrent jobs...`,
		)

		// GPU使用時は並列数を多めに、CPU使用時は控えめに設定
		const initialConcurrency =
			gpuAvailable && USE_GPU && GPU_TYPE !== "none"
				? Math.min(MAX_CONCURRENT, 16) // GPUの場合はより多く
				: Math.min(MAX_CONCURRENT, 6) // CPUの場合は控えめに

		console.log(`Starting processing with ${initialConcurrency} initial concurrent jobs...`)

		// 適応的並列処理実行
		const semaphore = new AdaptiveSemaphore(initialConcurrency, MAX_CONCURRENT)

		// 進捗表示用
		let completedCount = 0
		const startTime = Date.now()

		const promises = imagePaths.map((path, index) =>
			processFileWithSemaphoreAdaptive(
				path,
				gpuAvailable,
				semaphore,
				index,
				imagePaths.length,
			).then((result) => {
				completedCount++
				if (completedCount % 100 === 0 || completedCount === imagePaths.length) {
					const elapsed = (Date.now() - startTime) / 1000
					const rate = completedCount / elapsed
					const eta = (imagePaths.length - completedCount) / rate
					console.log(
						`Progress: ${completedCount}/${imagePaths.length} (${((completedCount / imagePaths.length) * 100).toFixed(1)}%) - ${rate.toFixed(1)} files/sec - ETA: ${eta.toFixed(0)}s`,
					)
				}
				return result
			}),
		)

		const allResults = await Promise.all(promises)
		results.push(...allResults)
	}

	return results
}

async function checkGPUSupport(): Promise<boolean> {
	if (!USE_GPU || GPU_TYPE === "none") return false

	// Check if encoder is available
	const encoderCommand = new Deno.Command("ffmpeg", {
		args: ["-hide_banner", "-encoders"],
	})

	const { stdout } = await encoderCommand.output()
	const output = new TextDecoder().decode(stdout)

	const requiredEncoder = {
		intel: "av1_qsv",
		nvidia: "av1_nvenc",
		amd: "av1_amf",
	}[GPU_TYPE]

	if (requiredEncoder && !output.includes(requiredEncoder)) {
		console.warn(`Warning: ${requiredEncoder} encoder not found. Falling back to CPU encoding.`)
		return false
	}

	// Test actual GPU initialization
	if (GPU_TYPE === "intel") {
		// Try QSV first
		try {
			const testCommand = new Deno.Command("ffmpeg", {
				args: [
					"-init_hw_device",
					"qsv=qsv:hw",
					"-f",
					"lavfi",
					"-i",
					"testsrc=duration=0.1:size=64x64:rate=1",
					"-c:v",
					"av1_qsv",
					"-global_quality",
					"50",
					"-frames:v",
					"1",
					"-f",
					"null",
					"-",
				],
				stdout: "null",
				stderr: "null",
			})
			const result = await testCommand.output()
			if (result.code === 0) return true
		} catch {}

		// Try VAAPI as fallback
		try {
			const testCommand = new Deno.Command("ffmpeg", {
				args: [
					"-vaapi_device",
					"/dev/dri/renderD128",
					"-f",
					"lavfi",
					"-i",
					"testsrc=duration=0.1:size=64x64:rate=1",
					"-c:v",
					"av1_vaapi",
					"-frames:v",
					"1",
					"-f",
					"null",
					"-",
				],
				stdout: "null",
				stderr: "null",
			})
			const result = await testCommand.output()
			return result.code === 0
		} catch {}
	} else if (GPU_TYPE === "nvidia") {
		try {
			const testCommand = new Deno.Command("ffmpeg", {
				args: [
					"-f",
					"lavfi",
					"-i",
					"testsrc=duration=0.1:size=256x256:rate=1",
					"-pix_fmt",
					"yuv420p",
					"-c:v",
					"av1_nvenc",
					"-preset",
					"p1",
					"-frames:v",
					"1",
					"-f",
					"null",
					"-",
				],
				stdout: "null",
				stderr: "null",
			})
			const result = await testCommand.output()
			return result.code === 0
		} catch {}
	}

	console.warn(
		`Warning: GPU acceleration test failed for ${GPU_TYPE}. Falling back to CPU encoding.`,
	)
	return false
}

async function main() {
	if (Deno.args.length === 0) {
		console.error(
			"Usage: deno run --allow-read --allow-write --allow-run compress-to-avif-gpu.ts <file-or-directory-path>",
		)
		console.error("\nGPU options (edit script to change):")
		console.error("  GPU_TYPE: 'auto' | 'intel' | 'nvidia' | 'amd' | 'none'")
		console.error("  USE_GPU: true | false")
		Deno.exit(1)
	}

	// GPU自動検出
	if (GPU_TYPE === "auto") {
		GPU_TYPE = await detectGPUType()
	}

	const gpuAvailable = await checkGPUSupport()

	const inputPath = Deno.args[0]

	try {
		await Deno.stat(inputPath)
	} catch {
		console.error(`Error: Path "${inputPath}" does not exist`)
		Deno.exit(1)
	}

	console.log(`Processing: ${inputPath}`)
	console.log(`Output directory: ${OUTPUT_BASE_DIR}`)
	console.log(`Compression quality: ${COMPRESSION_QUALITY}%`)
	console.log(
		`GPU acceleration: ${USE_GPU && gpuAvailable ? `${GPU_TYPE.toUpperCase()}` : "Disabled"}`,
	)
	console.log(`Parallel processing: Max ${MAX_CONCURRENT} concurrent jobs`)
	console.log("---")

	const results = await processPath(inputPath, gpuAvailable)

	console.log("\n=== Conversion Summary ===")
	const successful = results.filter((r) => r.success)
	const failed = results.filter((r) => !r.success)

	console.log(`Total files processed: ${results.length}`)
	console.log(`Successful: ${successful.length}`)
	console.log(`Failed: ${failed.length}`)

	if (failed.length > 0) {
		console.log("\n=== Failed Conversions ===")
		for (const result of failed) {
			console.error(`${result.source}: ${result.error}`)
		}
	}
}

if (import.meta.main) {
	main()
}
