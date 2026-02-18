<script setup lang="ts">
import { useImageConverter } from "./composables/useImageConverter.ts"
import { isAvifSupported } from "./utils/avif-converter.ts"
import FileDropZone from "./components/FileDropZone.vue"
import QualitySettings from "./components/QualitySettings.vue"
import ConversionProgress from "./components/ConversionProgress.vue"
import ResultList from "./components/ResultList.vue"

const {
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
} = useImageConverter()

const supported = isAvifSupported()
</script>

<template>
  <main>
    <h1>img-to-avif</h1>
    <p class="subtitle">画像をAVIF形式に変換するWebツール</p>

    <div v-if="!supported" class="unsupported-banner">
      このブラウザはAVIF変換に対応していません。Chrome 94+ / Edge 94+ をご利用ください。
    </div>

    <template v-else>
      <QualitySettings v-model="quality" />

      <FileDropZone @drop="convertFiles" />

      <ConversionProgress
        v-if="isConverting"
        :file-name="currentFileName"
        :completed="progress.completed"
        :total="progress.total"
      />

      <div v-if="hasResults" class="results-section">
        <div class="results-header">
          <h2>変換結果</h2>
          <div class="results-actions">
            <button
              v-if="results.length > 1"
              class="zip-button"
              @click="downloadAllAsZip"
            >
              ZIPでダウンロード
            </button>
            <button class="clear-button" @click="clearResults">クリア</button>
          </div>
        </div>
        <ResultList
          :results="results"
          :errors="errors"
          @download="downloadResult"
        />
      </div>
    </template>
  </main>
</template>

<style>
:root {
  --color-bg: #f5f5f7;
  --color-surface: #ffffff;
  --color-primary: #2563eb;
  --color-accent: #2563eb;
  --color-text: #1e293b;
  --color-text-muted: #64748b;
  --color-border: #e2e8f0;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background-color: var(--color-bg);
  color: var(--color-text);
  min-height: 100vh;
}

main {
  max-width: 960px;
  margin: 0 auto;
  padding: 2rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

h1 {
  font-size: 2rem;
}

.subtitle {
  color: var(--color-text-muted);
  margin-top: -1rem;
}

.unsupported-banner {
  padding: 1rem;
  background-color: #f44336;
  border-radius: 8px;
  text-align: center;
}

.results-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.results-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.results-header h2 {
  font-size: 1.3rem;
}

.results-actions {
  display: flex;
  gap: 0.5rem;
}

.zip-button {
  padding: 0.3rem 0.8rem;
  background-color: var(--color-accent);
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.85rem;
}

.zip-button:hover {
  opacity: 0.8;
}

.clear-button {
  padding: 0.3rem 0.8rem;
  background: none;
  border: 1px solid var(--color-text-muted);
  color: var(--color-text-muted);
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.85rem;
}

.clear-button:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

@media (max-width: 600px) {
  main {
    padding: 1rem;
  }

  h1 {
    font-size: 1.5rem;
  }

  .results-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
  }
}
</style>
