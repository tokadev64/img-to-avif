interface WorkerRequest {
	id: number
	imageData: ImageBitmap
	quality: number
	fileName: string
	relativePath?: string
}

interface WorkerResponse {
	id: number
	success: boolean
	blob?: Blob
	error?: string
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
	const { id, imageData, quality } = e.data

	try {
		const canvas = new OffscreenCanvas(imageData.width, imageData.height)
		const ctx = canvas.getContext("2d")
		if (!ctx) {
			throw new Error("Failed to get 2d context")
		}

		ctx.drawImage(imageData, 0, 0)
		imageData.close()

		const blob = await canvas.convertToBlob({
			type: "image/avif",
			quality,
		})

		const response: WorkerResponse = { id, success: true, blob }
		self.postMessage(response)
	} catch (error) {
		const response: WorkerResponse = {
			id,
			success: false,
			error: error instanceof Error ? error.message : String(error),
		}
		self.postMessage(response)
	}
}
