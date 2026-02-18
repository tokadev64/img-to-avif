export interface ConversionOptions {
	readonly quality: number // 0.0 - 1.0
}

export interface ConversionResult {
	readonly originalName: string
	readonly avifBlob: Blob
	readonly avifFileName: string
	readonly avifPath: string // フォルダ構造付きパス (例: "photos/sub/cat.avif")
	readonly originalSize: number
	readonly convertedSize: number
}

export interface ConversionError {
	readonly originalName: string
	readonly message: string
}

export const DEFAULT_QUALITY = 0.85

export const SUPPORTED_IMAGE_TYPES = [
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/bmp",
	"image/gif",
] as const

export type SupportedImageType = (typeof SUPPORTED_IMAGE_TYPES)[number]

export interface BatchConversionResult {
	readonly results: ConversionResult[]
	readonly errors: ConversionError[]
	readonly totalFiles: number
}

export type ProgressCallback = (completed: number, total: number, fileName: string) => void
