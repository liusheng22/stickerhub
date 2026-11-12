import { describe, expect, it } from 'vitest'
import { catalogQuotaErrorData, catalogQuotaExhaustedCode, isCatalogQuotaExhausted } from '../shared/utils/catalog-errors'

describe('catalog quota errors', () => {
  it('recognizes the API response and Nuxt error data shapes', () => {
    expect(isCatalogQuotaExhausted({ error: { code: catalogQuotaExhaustedCode } })).toBe(true)
    expect(isCatalogQuotaExhausted({ data: { error: { code: catalogQuotaExhaustedCode } } })).toBe(true)
    expect(catalogQuotaErrorData({ data: { error: { code: catalogQuotaExhaustedCode } } })).toEqual({
      code: catalogQuotaExhaustedCode,
    })
  })

  it('does not classify unrelated failures as quota exhaustion', () => {
    expect(isCatalogQuotaExhausted({ data: { error: { code: 'internal_error' } } })).toBe(false)
    expect(catalogQuotaErrorData(new Error('network unavailable'))).toBeUndefined()
  })
})
