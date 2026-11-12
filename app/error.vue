<script setup lang="ts">
import { isCatalogQuotaExhausted } from '#shared/utils/catalog-errors'
import { publicSupporters, type PublicSupporter } from '#shared/data/supporters'

const props = defineProps<{
  error: {
    statusCode?: number
    data?: unknown
  }
}>()

const { locale, t } = useI18n()
const localePath = useLocalePath()
const statusCode = computed(() => props.error.statusCode || 500)
const catalogQuotaExhausted = computed(() => isCatalogQuotaExhausted(props.error.data))
const supportOpen = ref(false)
const supporters = computed(() => publicSupporters)
const title = computed(() => (
  statusCode.value === 404
    ? t('error.notFoundTitle')
    : catalogQuotaExhausted.value
      ? t('error.quotaTitle')
    : t('error.unavailableTitle')
))
const description = computed(() => (
  statusCode.value === 404
    ? t('error.notFoundDescription')
    : catalogQuotaExhausted.value
      ? t('error.quotaDescription')
    : t('error.unavailableDescription')
))

function openSupportPage() {
  clearError({ redirect: localePath({ name: 'support' }) })
}

function toggleSupport() {
  supportOpen.value = !supportOpen.value
}

function formatSupportAmount(supporter: PublicSupporter) {
  const fractionDigits = Number.isInteger(supporter.amount) ? 0 : 2
  const amount = new Intl.NumberFormat(locale.value, {
    minimumFractionDigits: 0,
    maximumFractionDigits: fractionDigits,
  }).format(supporter.amount)

  return `${supporter.currency === 'CNY' ? '¥' : '$'}${amount}`
}
</script>

<template>
  <main class="flex min-h-dvh items-center bg-paper py-8 sm:py-14 lg:py-20">
    <UContainer v-if="statusCode === 404 || !catalogQuotaExhausted" class="flex min-h-[52vh] max-w-3xl items-center justify-center">
      <UEmpty
        :title="title"
        :description="description"
        :icon="statusCode === 404 ? 'i-lucide-map-pin-off' : 'i-lucide-server-off'"
        variant="subtle"
        size="lg"
      >
        <template #actions>
          <UButton
            :label="t('error.browse')"
            icon="i-lucide-arrow-left"
            @click="clearError({ redirect: localePath({ name: 'albums' }) })"
          />
        </template>
      </UEmpty>
    </UContainer>

    <UContainer v-else class="max-w-[80rem]">
      <section class="overflow-hidden border-2 border-ink bg-paper shadow-[8px_8px_0_#171717]" aria-labelledby="service-unavailable-title">
        <div class="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(18rem,.75fr)]">
          <div class="p-7 sm:p-10 lg:p-14">
            <div class="grid size-12 place-items-center border-2 border-ink bg-paper shadow-[3px_3px_0_#171717]" aria-hidden="true">
              <UIcon name="i-lucide-server-off" class="size-6" />
            </div>
            <p class="mt-8 font-mono text-xs font-bold uppercase tracking-[.12em] text-brand-600">{{ t('error.supportEyebrow') }}</p>
            <h1 id="service-unavailable-title" class="mt-3 whitespace-nowrap font-display text-[clamp(1.75rem,5vw,4.25rem)] font-extrabold leading-[.9]">
              {{ title }}
            </h1>
            <p class="mt-5 max-w-[57ch] text-base leading-7 text-ink/75 sm:text-lg sm:leading-8">{{ description }}</p>
            <p class="mt-4 max-w-[58ch] text-sm leading-6 text-ink/65">{{ t('error.supportDescription') }}</p>

            <div class="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <UButton
                :label="supportOpen ? t('error.hideSupport') : t('error.showSupport')"
                :icon="supportOpen ? 'i-lucide-chevron-up' : 'i-lucide-heart-handshake'"
                class="offset-action min-h-11 justify-center sm:w-auto"
                :aria-expanded="supportOpen"
                aria-controls="error-support-options"
                @click="toggleSupport"
              />
              <UButton
                :label="t('error.supportPage')"
                icon="i-lucide-arrow-up-right"
                trailing
                color="neutral"
                variant="outline"
                class="min-h-11 justify-center border-ink bg-paper sm:w-auto"
                @click="openSupportPage"
              />
            </div>
            <p class="mt-4 text-sm leading-6 text-ink/55">{{ t('error.supportNote') }}</p>
          </div>

          <aside class="border-t-2 border-ink bg-mint p-7 sm:p-10 lg:border-l-2 lg:border-t-0 lg:p-12" :aria-label="t('error.costSummaryLabel')">
            <div class="grid size-12 place-items-center border-2 border-ink bg-paper shadow-[3px_3px_0_#171717]" aria-hidden="true">
              <UIcon name="i-lucide-server" class="size-6" />
            </div>
            <p class="mt-8 font-mono text-xs font-bold uppercase tracking-[.12em] text-ink/60">{{ t('error.monthlyCostLabel') }}</p>
            <p class="mt-3 whitespace-nowrap font-display text-[clamp(2.55rem,4vw,3.5rem)] font-extrabold leading-none">{{ t('error.monthlyCostValue') }}</p>
            <p class="mt-5 text-sm leading-6 text-ink/70">{{ t('error.monthlyCostDescription') }}</p>
          </aside>
        </div>

        <section
          v-if="supportOpen"
          id="error-support-options"
          class="grid border-t-2 border-ink bg-sky sm:grid-cols-[minmax(0,1fr)_minmax(15rem,.72fr)] lg:grid-cols-[minmax(0,1.25fr)_minmax(18rem,.75fr)]"
          aria-labelledby="support-qr-title"
          aria-live="polite"
        >
          <div class="p-7 sm:p-10">
            <p class="font-mono text-xs font-bold uppercase tracking-[.12em] text-ink/65">{{ t('error.qrEyebrow') }}</p>
            <h2 id="support-qr-title" class="mt-3 font-display text-[clamp(1.75rem,3.25vw,2.75rem)] font-extrabold leading-[.95] lg:whitespace-nowrap">{{ t('error.qrTitle') }}</h2>
            <p class="mt-4 max-w-[39ch] text-base leading-7 text-ink/75">{{ t('error.qrDescription') }}</p>
            <div v-if="supporters.length" class="mt-7 border-t-2 border-ink/15 pt-5">
              <div class="flex items-baseline justify-between gap-4">
                <p class="font-mono text-xs font-bold uppercase tracking-[.12em] text-ink/65">{{ t('error.supportersEyebrow') }}</p>
                <span class="font-mono text-xs text-ink/55">{{ t('error.supporterCount', { count: supporters.length }) }}</span>
              </div>
              <ul class="mt-3 border border-ink bg-paper" :aria-label="t('error.supportersEyebrow')">
                <li
                  v-for="supporter in supporters"
                  :key="`${supporter.name}-${supporter.currency}-${supporter.amount}`"
                  class="flex min-h-12 items-center justify-between gap-4 border-b border-ink/20 px-4 py-3 last:border-b-0"
                >
                  <span class="min-w-0 truncate font-semibold">{{ supporter.name }}</span>
                  <span class="shrink-0 font-mono text-sm font-bold">{{ formatSupportAmount(supporter) }}</span>
                </li>
              </ul>
            </div>
          </div>
          <figure class="flex flex-col items-center justify-center border-t-2 border-ink bg-ink p-6 sm:border-l-2 sm:border-t-0 sm:p-8">
            <img
              src="/images/support/wechat-appreciation.jpg"
              :alt="t('support.wechatQrAlt')"
              width="1152"
              height="1152"
              class="aspect-square w-full max-w-[230px] border border-paper/35 object-contain"
            >
            <figcaption class="mt-4 text-center font-mono text-xs text-paper/75">{{ t('support.wechatTitle') }}</figcaption>
          </figure>
        </section>
      </section>
    </UContainer>
  </main>
</template>
