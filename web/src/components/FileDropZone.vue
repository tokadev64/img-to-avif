<script setup lang="ts">
import { ref } from "vue"
import { SUPPORTED_IMAGE_TYPES } from "../types/index.ts"

const emit = defineEmits<{
	drop: [files: File[]]
}>()

const isDragOver = ref(false)

const acceptTypes = SUPPORTED_IMAGE_TYPES.join(",")

function handleDragOver(e: DragEvent): void {
	e.preventDefault()
	isDragOver.value = true
}

function handleDragLeave(): void {
	isDragOver.value = false
}

function handleDrop(e: DragEvent): void {
	e.preventDefault()
	isDragOver.value = false
	const files = Array.from(e.dataTransfer?.files ?? [])
	if (files.length > 0) {
		emit("drop", files)
	}
}

function handleFileInput(e: Event): void {
	const input = e.target as HTMLInputElement
	const files = Array.from(input.files ?? [])
	if (files.length > 0) {
		emit("drop", files)
	}
	input.value = ""
}
</script>

<template>
  <div
    class="drop-zone"
    :class="{ 'drag-over': isDragOver }"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <div class="drop-zone-content">
      <p class="drop-zone-icon">📁</p>
      <p class="drop-zone-text">画像をドラッグ＆ドロップ</p>
      <p class="drop-zone-sub">または</p>
      <div class="drop-zone-buttons">
        <label class="drop-zone-button">
          ファイルを選択
          <input
            type="file"
            :accept="acceptTypes"
            multiple
            hidden
            @change="handleFileInput"
          />
        </label>
        <label class="drop-zone-button drop-zone-button-secondary">
          フォルダを選択
          <input
            type="file"
            webkitdirectory
            hidden
            @change="handleFileInput"
          />
        </label>
      </div>
      <p class="drop-zone-formats">対応形式: JPEG, PNG, WebP, BMP, GIF</p>
    </div>
  </div>
</template>

<style scoped>
.drop-zone {
  border: 2px dashed var(--color-text-muted);
  border-radius: 12px;
  padding: 3rem 2rem;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s;
}

.drop-zone.drag-over {
  border-color: var(--color-accent);
  background-color: rgba(37, 99, 235, 0.05);
}

.drop-zone:hover {
  border-color: var(--color-accent);
}

.drop-zone-icon {
  font-size: 3rem;
  margin-bottom: 0.5rem;
}

.drop-zone-text {
  font-size: 1.2rem;
  margin-bottom: 0.5rem;
}

.drop-zone-sub {
  color: var(--color-text-muted);
  margin-bottom: 0.5rem;
}

.drop-zone-buttons {
  display: flex;
  gap: 0.75rem;
  justify-content: center;
}

.drop-zone-button {
  display: inline-block;
  padding: 0.5rem 1.5rem;
  background-color: var(--color-accent);
  color: white;
  border-radius: 6px;
  cursor: pointer;
  transition: opacity 0.2s;
}

.drop-zone-button-secondary {
  background-color: var(--color-primary);
}

.drop-zone-button:hover {
  opacity: 0.8;
}

.drop-zone-formats {
  margin-top: 1rem;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}
</style>
