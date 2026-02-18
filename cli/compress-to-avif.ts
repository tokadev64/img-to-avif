#!/usr/bin/env -S deno run --allow-read --allow-write --allow-run

import { ensureDir } from "@std/fs/ensure-dir"
import { walk } from "@std/fs/walk"
import { basename, dirname, extname, join } from "@std/path"

const OUTPUT_BASE_DIR = "/mnt/d/pictures/avif"
const COMPRESSION_QUALITY = 85 // より高品質に設定（ノイズ削減のため）
const SUPPORTED_FORMATS = [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff", ".tif"]

// エンコーダーオプション: "aom", "rav1e", "svt"
const ENCODER = "aom"

// より高品質で、ノイズを減らすための追加設定
const USE_LOSSLESS_COLOR = false // ロスレスカラーを使用するか
const USE_SHARP_YUV = true // シャープYUV変換を使用するか

interface ConversionResult {
	source: string
	destination: string
	success: boolean
	error?: string
}

async function isImageFile(path: string): Promise<boolean> {
	const ext = extname(path).toLowerCase()
	return SUPPORTED_FORMATS.includes(ext)
}

async function convertToAvif(sourcePath: string, destPath: string): Promise<void> {
	const args = [
		"--codec",
		ENCODER,
		"--min",
		"0",
		"--max",
		USE_LOSSLESS_COLOR ? "0" : String(100 - COMPRESSION_QUALITY),
		"--minalpha",
		"0",
		"--maxalpha",
		String(100 - COMPRESSION_QUALITY),
		"--yuv",
		"444",
		"--speed",
		"0", // 最も遅いが最高品質
		"--jobs",
		"8",
	]

	// 品質設定
	if (USE_LOSSLESS_COLOR) {
		args.push("--lossless")
	} else {
		args.push("-q", String(COMPRESSION_QUALITY))
	}

	args.push("--qalpha", String(COMPRESSION_QUALITY))

	// シャープYUV変換の使用
	if (USE_SHARP_YUV) {
		args.push("--sharpyuv")
	}

	// ビット深度とレンジ
	args.push("--depth", "10")
	args.push("--range", "full")

	// AOMエンコーダー固有の設定（ノイズ削減最大化）
	if (ENCODER === "aom") {
		args.push(
			"-a",
			"cpu-used=0", // 最高品質設定
			"-a",
			"aq-mode=1", // バリアンスベースの適応量子化
			"-a",
			"enable-chroma-deltaq=1",
			"-a",
			"sharpness=0",
			"-a",
			"tune=ssim",
			"-a",
			"end-usage=q",
			"-a",
			`cq-level=${String(100 - COMPRESSION_QUALITY)}`,
			"-a",
			"enable-qm=1",
			"-a",
			"qm-min=0",
			"-a",
			"qm-max=4", // さらに控えめな量子化
			"-a",
			"deltaq-mode=3",
			"-a",
			"enable-dnl-denoising=0", // デノイジングを無効化（詳細を保持）
			"-a",
			"noise-sensitivity=0", // ノイズ感度を0に
			"-a",
			"arnr-strength=0", // 時間的ノイズ削減を無効化
			"-a",
			"arnr-maxframes=0",
			"-a",
			"enable-global-motion=1",
			"-a",
			"enable-warped-motion=1",
		)
	}

	args.push(sourcePath, destPath)

	const command = new Deno.Command("avifenc", {
		args: args,
	})

	const { code, stderr } = await command.output()

	if (code !== 0) {
		const error = new TextDecoder().decode(stderr)
		throw new Error(`avifenc conversion failed: ${error}`)
	}
}

async function processFile(filePath: string): Promise<ConversionResult> {
	try {
		// フルパスをそのまま使用して出力先を決定
		const destDir = join(OUTPUT_BASE_DIR, dirname(filePath))
		const destFilename = `${basename(filePath, extname(filePath))}.avif`
		const destPath = join(destDir, destFilename)

		await ensureDir(destDir)

		console.log(`Converting: ${filePath} -> ${destPath}`)
		await convertToAvif(filePath, destPath)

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

async function processPath(inputPath: string): Promise<ConversionResult[]> {
	const results: ConversionResult[] = []
	const stats = await Deno.stat(inputPath)

	if (stats.isFile) {
		if (await isImageFile(inputPath)) {
			const result = await processFile(inputPath)
			results.push(result)
		} else {
			console.log(`Skipping non-image file: ${inputPath}`)
		}
	} else if (stats.isDirectory) {
		for await (const entry of walk(inputPath, { includeDirs: false })) {
			if (await isImageFile(entry.path)) {
				const result = await processFile(entry.path)
				results.push(result)
			}
		}
	}

	return results
}

async function main() {
	if (Deno.args.length === 0) {
		console.error(
			"Usage: deno run --allow-read --allow-write --allow-run compress-to-avif.ts <file-or-directory-path>",
		)
		Deno.exit(1)
	}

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
	console.log("---")

	const results = await processPath(inputPath)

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
