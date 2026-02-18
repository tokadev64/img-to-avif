import { toAvifFileName } from "./avif-converter.ts"

export interface FileWithPath {
	readonly file: File
	readonly relativePath: string
}

export function extractRelativePath(file: File): string {
	const webkitPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath
	if (webkitPath) {
		return webkitPath
	}
	return file.name
}

export function toAvifPath(relativePath: string): string {
	const parts = relativePath.split("/")
	const fileName = parts[parts.length - 1]
	const dirParts = parts.slice(0, -1)
	const avifName = toAvifFileName(fileName)

	if (dirParts.length === 0) return avifName
	return [...dirParts, avifName].join("/")
}

export function buildFileWithPaths(files: readonly File[]): FileWithPath[] {
	return files.map((file) => ({
		file,
		relativePath: extractRelativePath(file),
	}))
}
