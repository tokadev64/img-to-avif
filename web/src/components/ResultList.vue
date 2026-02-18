<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue"
import type { ConversionError, ConversionResult } from "../types/index.ts"

const props = defineProps<{
	results: ConversionResult[]
	errors: ConversionError[]
}>()

const emit = defineEmits<{
	download: [result: ConversionResult]
}>()

const thumbnailUrls = ref<Map<string, string>>(new Map())

function updateThumbnails(results: ConversionResult[]): void {
	for (const url of thumbnailUrls.value.values()) {
		URL.revokeObjectURL(url)
	}
	const newMap = new Map<string, string>()
	for (const result of results) {
		newMap.set(result.originalName, URL.createObjectURL(result.avifBlob))
	}
	thumbnailUrls.value = newMap
}

watch(() => props.results, updateThumbnails, { immediate: true })

onUnmounted(() => {
	for (const url of thumbnailUrls.value.values()) {
		URL.revokeObjectURL(url)
	}
})

function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function sizeChangeLabel(original: number, converted: number): string {
	if (original === 0) return "0%"
	const ratio = (1 - converted / original) * 100
	if (ratio >= 0) {
		return `${ratio.toFixed(1)}% 削減`
	}
	return `${Math.abs(ratio).toFixed(1)}% 増加`
}
</script>

<template>
  <div>
    <div class="result-grid">
      <div v-for="result in results" :key="result.originalName" class="result-card">
        <div class="thumbnail-wrapper">
          <img
            v-if="thumbnailUrls.get(result.originalName)"
            :src="thumbnailUrls.get(result.originalName)"
            :alt="result.avifFileName"
            class="thumbnail"
          />
          <button class="download-icon-button" @click="emit('download', result)" title="ダウンロード">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path d="M10 3v10m0 0l-3.5-3.5M10 13l3.5-3.5M3 17h14"
                stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
        <div class="result-meta">
          <span class="result-name">{{ result.avifFileName }}</span>
          <span class="result-size">
            {{ formatSize(result.originalSize) }} → {{ formatSize(result.convertedSize) }}
            ({{ sizeChangeLabel(result.originalSize, result.convertedSize) }})
          </span>
        </div>
      </div>
    </div>

    <div v-if="errors.length > 0" class="error-list">
      <div v-for="error in errors" :key="error.originalName" class="error-item">
        <span class="error-name">{{ error.originalName }}</span>
        <span class="error-message">{{ error.message }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.result-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1rem;
}

.result-card {
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  overflow: hidden;
  transition: box-shadow 0.2s;
}

.result-card:hover {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.thumbnail-wrapper {
  position: relative;
  aspect-ratio: 1;
  background-color: var(--color-bg);
  overflow: hidden;
}

.thumbnail {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.download-icon-button {
  position: absolute;
  bottom: 8px;
  right: 8px;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--color-accent);
  color: white;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition: opacity 0.2s;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
}

.download-icon-button:hover {
  opacity: 0.85;
}

.result-meta {
  border-top: 1px solid var(--color-border);
  padding: 0.6rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.result-name {
  font-size: 0.85rem;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-size {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.error-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1rem;
}

.error-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem 1rem;
  background-color: var(--color-surface);
  border-radius: 8px;
  border-left: 3px solid #ef4444;
}

.error-name {
  font-weight: 500;
}

.error-message {
  font-size: 0.85rem;
  color: #ef4444;
}
</style>
