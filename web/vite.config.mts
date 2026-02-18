import vue from "@vitejs/plugin-vue"
import { defineConfig } from "vite"

export default defineConfig({
	base: "/img-to-avif/",
	plugins: [vue()],
	build: {
		outDir: "dist",
	},
})
