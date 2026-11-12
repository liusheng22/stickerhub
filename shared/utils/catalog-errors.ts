export const catalogQuotaExhaustedCode = 'catalog_quota_exhausted'

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null
}

export function isCatalogQuotaExhausted(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (value.code === catalogQuotaExhaustedCode) return true

  const data = isRecord(value.data) ? value.data : value
  const error = data.error

  return isRecord(error) && error.code === catalogQuotaExhaustedCode
}

export function catalogQuotaErrorData(value: unknown) {
  return isCatalogQuotaExhausted(value) ? { code: catalogQuotaExhaustedCode } : undefined
}
