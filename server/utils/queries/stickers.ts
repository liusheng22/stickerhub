import type {
  AlbumDetail,
  AlbumPagePayload,
  AlbumSummary,
  CreatorPagePayload,
  CreatorSummary,
  CursorPage,
  HomePayload,
  NumberedPage,
  RelatedAlbumGroup,
  RelatedAlbumReason,
  StickerMember,
  StickerPreview,
} from '#shared/types/stickers'
import {
  creatorLabel,
  deriveSeriesKey,
} from '../../../shared/utils/related'
import { selectOne, selectRows } from '../db'

export interface AlbumListOptions {
  q?: string
  status?: number
  attr?: number
  cursor?: string
  limit: number
}

export interface SiteAlbumPageOptions {
  q?: string
  page: number
  limit: number
}

export interface MemberListOptions {
  cursor?: string
  limit: number
}

export interface CreatorListOptions {
  q?: string
  cursor?: string
  limit: number
}

function albumSummaryColumnsForProduct(alias: string): string {
  return `
    ${alias}.product_id, ${alias}.pack_name, ${alias}.description,
    ${alias}.status, ${alias}.attr, ${alias}.price_text,
    ${alias}.icon_url, ${alias}.thumb_url, ${alias}.banner_url,
    ${alias}.version_a, ${alias}.version_b, ${alias}.detail_status,
    stats.member_count
  `
}

const safeMemberColumns = `
  product_id, pack_name, member_index, md5, display_name,
  caption, attached_text, cdn_url, thumb_url, extern_url,
  extern_md5, file_size, attr
`

const stickerPreviewColumns = `
  member_index, md5, display_name, caption, attached_text,
  cdn_url, thumb_url
`

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : value == null ? null : String(value)
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'bigint') {
    return Number(value)
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  }

  return null
}

function requiredString(value: unknown): string {
  return asString(value) ?? ''
}

function requiredNumber(value: unknown): number {
  return asNumber(value) ?? 0
}

function asPublicUrl(value: unknown): string | null {
  const url = asString(value)
  return url?.replace(/^http:\/\//i, 'https://') ?? null
}

function mapAlbumSummary(row: Record<string, unknown>): AlbumSummary {
  return {
    productId: requiredString(row.product_id),
    packName: requiredString(row.pack_name),
    description: asString(row.description),
    status: asNumber(row.status),
    attr: asNumber(row.attr),
    priceText: asString(row.price_text),
    iconUrl: asPublicUrl(row.icon_url),
    thumbUrl: asPublicUrl(row.thumb_url),
    bannerUrl: asPublicUrl(row.banner_url),
    versionA: asString(row.version_a),
    versionB: asString(row.version_b),
    detailStatus: asString(row.detail_status),
    memberCount: requiredNumber(row.member_count),
  }
}

function mapAlbumDetail(row: Record<string, unknown>): AlbumDetail {
  return {
    ...mapAlbumSummary(row),
    price: asString(row.price),
    currency: asString(row.currency),
    useLimit: asString(row.use_limit),
    copyright: asString(row.copyright),
    detailReason: asString(row.detail_reason),
    detailVersion: asString(row.detail_version),
  }
}

function mapMember(row: Record<string, unknown>): StickerMember {
  return {
    productId: requiredString(row.product_id),
    packName: asString(row.pack_name),
    memberIndex: asNumber(row.member_index),
    md5: requiredString(row.md5),
    displayName: asString(row.display_name),
    caption: asString(row.caption),
    attachedText: asString(row.attached_text),
    cdnUrl: asPublicUrl(row.cdn_url),
    thumbUrl: asPublicUrl(row.thumb_url),
    externUrl: asPublicUrl(row.extern_url),
    externMd5: asString(row.extern_md5),
    fileSize: asString(row.file_size),
    attr: asNumber(row.attr),
  }
}

function mapStickerPreview(row: Record<string, unknown>): StickerPreview {
  return {
    memberIndex: asNumber(row.member_index),
    md5: requiredString(row.md5),
    displayName: asString(row.display_name),
    caption: asString(row.caption),
    attachedText: asString(row.attached_text),
    cdnUrl: asPublicUrl(row.cdn_url),
    thumbUrl: asPublicUrl(row.thumb_url),
  }
}

function mapCreatorSummary(row: Record<string, unknown>): CreatorSummary {
  const name = requiredString(row.creator_name)
  return {
    slug: requiredString(row.slug),
    name,
    albumCount: requiredNumber(row.album_count),
    stickerCount: requiredNumber(row.sticker_count),
    coverUrl: asPublicUrl(row.cover_url),
  }
}

function toCursorPage<T extends { productId?: string, md5?: string }>(
  rows: T[],
  limit: number,
  key: 'productId' | 'md5',
): CursorPage<T> {
  const hasNextPage = rows.length > limit
  const data = hasNextPage ? rows.slice(0, limit) : rows
  const last = data.at(-1)

  return {
    data,
    nextCursor: hasNextPage ? last?.[key] ?? null : null,
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

export async function listAlbums(options: AlbumListOptions): Promise<CursorPage<AlbumSummary>> {
  const rows = await selectRows(
    `
      SELECT ${albumSummaryColumnsForProduct('p')}
      FROM products AS p
      JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
      WHERE (:cursor IS NULL OR p.product_id > :cursor)
        AND (:query IS NULL OR p.pack_name LIKE :query ESCAPE '\\' OR p.description LIKE :query ESCAPE '\\')
        AND (:status IS NULL OR p.status = :status)
        AND (:attr IS NULL OR p.attr = :attr)
      ORDER BY p.product_id
      LIMIT :limit
    `,
    {
      cursor: options.cursor ?? null,
      query: options.q ? `%${escapeLike(options.q)}%` : null,
      status: options.status ?? null,
      attr: options.attr ?? null,
      limit: options.limit + 1,
    },
  )

  return toCursorPage(rows.map(mapAlbumSummary), options.limit, 'productId')
}

export async function listSiteAlbumPage(options: SiteAlbumPageOptions): Promise<NumberedPage<AlbumSummary>> {
  const query = options.q ? `%${escapeLike(options.q)}%` : null

  if (!query) {
    const totals = await selectOne('SELECT album_count FROM catalog_totals')
    const total = requiredNumber(totals?.album_count)
    const page = Math.min(options.page, Math.max(1, Math.ceil(total / options.limit)))
    const rows = await selectRows(
      `
        SELECT ${albumSummaryColumnsForProduct('p')}
        FROM (
          SELECT product_id FROM products ORDER BY product_id LIMIT :limit OFFSET :offset
        ) AS page
        JOIN products AS p ON p.product_id = page.product_id
        JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
        ORDER BY p.product_id
      `,
      {
        limit: options.limit,
        offset: (page - 1) * options.limit,
      },
    )

    return {
      data: rows.map(mapAlbumSummary),
      page,
      pageSize: options.limit,
      total,
    }
  }

  let rows = await selectRows(
    `
      SELECT ${albumSummaryColumnsForProduct('p')}, COUNT(*) OVER() AS total_count
      FROM products AS p
      JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
      WHERE p.pack_name LIKE :query ESCAPE '\\' OR p.description LIKE :query ESCAPE '\\'
      ORDER BY p.product_id
      LIMIT :limit OFFSET :offset
    `,
    {
      query,
      limit: options.limit,
      offset: (options.page - 1) * options.limit,
    },
  )

  let total = requiredNumber(rows[0]?.total_count)
  const lastPage = Math.max(1, Math.ceil(total / options.limit))
  let page = Math.min(options.page, lastPage)

  // A window count is unavailable when an offset is beyond the last row.
  // Only this exceptional path needs a count and a second page query.
  if (rows.length === 0 && options.page > 1) {
    const totalRow = await selectOne(
      `
        SELECT COUNT(*) AS count
        FROM products
        WHERE pack_name LIKE :query ESCAPE '\\' OR description LIKE :query ESCAPE '\\'
      `,
      { query },
    )
    total = requiredNumber(totalRow?.count)
    page = Math.max(1, Math.ceil(total / options.limit))

    if (total > 0) {
      rows = await selectRows(
        `
          SELECT ${albumSummaryColumnsForProduct('p')}
          FROM products AS p
          JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
          WHERE p.pack_name LIKE :query ESCAPE '\\' OR p.description LIKE :query ESCAPE '\\'
          ORDER BY p.product_id
          LIMIT :limit OFFSET :offset
        `,
        {
          query,
          limit: options.limit,
          offset: (page - 1) * options.limit,
        },
      )
    }
  }

  return {
    data: rows.map(mapAlbumSummary),
    page,
    pageSize: options.limit,
    total,
  }
}

export async function listCreators(options: CreatorListOptions): Promise<CursorPage<CreatorSummary>> {
  const rows = await selectRows(
    `
      SELECT normalized_copyright, creator_name, slug, album_count, sticker_count, cover_url
      FROM catalog_creators
      WHERE normalized_copyright > :cursor
        AND (:query IS NULL OR normalized_copyright LIKE :query ESCAPE '\\')
      ORDER BY normalized_copyright
      LIMIT :limit
    `,
    {
      cursor: options.cursor ?? '',
      query: options.q ? `%${escapeLike(options.q.toLocaleLowerCase())}%` : null,
      limit: options.limit + 1,
    },
  )

  const hasNextPage = rows.length > options.limit
  const pageRows = hasNextPage ? rows.slice(0, options.limit) : rows

  return {
    data: pageRows.map(mapCreatorSummary),
    nextCursor: hasNextPage ? asString(pageRows.at(-1)?.normalized_copyright) : null,
  }
}

export async function getCreatorPagePayload(slug: string): Promise<CreatorPagePayload | null> {
  const creatorRow = await selectOne(
    `
      SELECT normalized_copyright, creator_name, slug, album_count, sticker_count, cover_url
      FROM catalog_creators
      WHERE slug = :slug
      ORDER BY normalized_copyright
      LIMIT 1
    `,
    { slug },
  )

  if (!creatorRow) {
    return null
  }

  const normalizedCreator = requiredString(creatorRow.normalized_copyright)
  const albumRows = await selectRows(
    `
      SELECT ${albumSummaryColumnsForProduct('p')}
      FROM catalog_album_stats AS stats
      JOIN products AS p ON p.product_id = stats.product_id
      WHERE stats.normalized_copyright = :copyright
      ORDER BY stats.member_count DESC, stats.product_id
    `,
    { copyright: normalizedCreator },
  )

  return {
    creator: mapCreatorSummary(creatorRow),
    albums: albumRows.map(mapAlbumSummary),
  }
}

export async function getAlbumByProductId(productId: string): Promise<AlbumDetail | null> {
  const row = await selectOne(
    `
      SELECT
        p.product_id, p.pack_name, p.description, p.status, p.attr,
        p.price_text, p.icon_url, p.thumb_url, p.banner_url,
        p.version_a, p.version_b, p.detail_status,
        p.price, p.currency, p.use_limit, p.copyright,
        p.detail_reason, p.detail_version,
        stats.member_count
      FROM products AS p
      JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
      WHERE p.product_id = :productId
    `,
    { productId },
  )

  return row ? mapAlbumDetail(row) : null
}

export async function listAlbumMembers(
  productId: string,
  options: MemberListOptions,
): Promise<CursorPage<StickerMember>> {
  const rows = await selectRows(
    `
      SELECT ${safeMemberColumns}
      FROM app_album_members
      WHERE product_id = :productId
        AND (:cursor IS NULL OR md5 > :cursor)
      ORDER BY md5
      LIMIT :limit
    `,
    {
      productId,
      cursor: options.cursor ?? null,
      limit: options.limit + 1,
    },
  )

  return toCursorPage(rows.map(mapMember), options.limit, 'md5')
}

export async function listAlbumMembersInPackOrder(productId: string): Promise<StickerPreview[]> {
  const rows = await selectRows(
    `
      SELECT ${stickerPreviewColumns}
      FROM app_album_members
      WHERE product_id = :productId
      ORDER BY
        CASE WHEN member_index IS NULL THEN 1 ELSE 0 END,
        member_index,
        md5
    `,
    { productId },
  )

  return rows.map(mapStickerPreview)
}

export async function getMemberByMd5(md5: string): Promise<StickerMember | null> {
  const row = await selectOne(
    `
      SELECT
        m.product_id, p.pack_name, m.member_index, m.md5,
        COALESCE(NULLIF(m.caption, ''), NULLIF(m.attached_text, ''), m.md5) AS display_name,
        m.caption, m.attached_text, m.cdn_url, m.thumb_url,
        m.extern_url, m.extern_md5, m.file_size, m.attr
      FROM members AS m
      LEFT JOIN products AS p ON p.product_id = m.product_id
      WHERE m.md5 = :md5
    `,
    { md5 },
  )

  return row ? mapMember(row) : null
}

export async function getHomePayload(): Promise<HomePayload> {
  const [albums, totals] = await Promise.all([
    selectRows(`
      SELECT ${albumSummaryColumnsForProduct('p')}
      FROM products AS p
      JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
      ORDER BY p.product_id
      LIMIT 12
    `),
    selectOne('SELECT album_count, sticker_count FROM catalog_totals'),
  ])

  const mappedAlbums = albums.map(mapAlbumSummary)

  return {
    albums: mappedAlbums,
    albumCount: requiredNumber(totals?.album_count),
    stickerCount: requiredNumber(totals?.sticker_count),
    searchTrails: mappedAlbums
      .map((album) => album.packName.trim())
      .filter((name, index, names) => name.length > 0 && names.indexOf(name) === index)
      .slice(0, 6),
  }
}

async function getRelatedAlbumGroups(album: AlbumDetail): Promise<RelatedAlbumGroup[]> {
  const rows = await selectRows(
    `
      SELECT recommendations.reason, ${albumSummaryColumnsForProduct('p')}
      FROM catalog_related_albums AS recommendations
      JOIN products AS p ON p.product_id = recommendations.related_product_id
      JOIN catalog_album_stats AS stats ON stats.product_id = p.product_id
      WHERE recommendations.product_id = :productId
      ORDER BY recommendations.position
    `,
    { productId: album.productId },
  )

  const labels: Record<RelatedAlbumReason, string> = {
    creator: `More from ${creatorLabel(album.copyright)}`,
    series: `More in the ${deriveSeriesKey(album.packName)} series`,
    fallback: 'More to explore',
  }
  const groups = new Map<RelatedAlbumReason, RelatedAlbumGroup>()
  for (const row of rows) {
    // The catalog builder and the database CHECK constrain reason to the three values above.
    const reason = row.reason as RelatedAlbumReason
    const group = groups.get(reason) ?? { reason, label: labels[reason], items: [] }
    group.items.push(mapAlbumSummary(row))
    groups.set(reason, group)
  }

  return [...groups.values()]
}

export async function getAlbumPagePayload(productId: string): Promise<AlbumPagePayload | null> {
  const album = await getAlbumByProductId(productId)

  if (!album) {
    return null
  }

  const [members, relatedGroups] = await Promise.all([
    listAlbumMembersInPackOrder(productId),
    getRelatedAlbumGroups(album),
  ])

  return {
    album,
    members,
    relatedGroups,
  }
}

export async function listSitemapAlbums(): Promise<Array<{ productId: string }>> {
  const rows = await selectRows(
    'SELECT product_id FROM products ORDER BY product_id',
  )

  return rows.map((row) => ({ productId: requiredString(row.product_id) }))
}

export async function listSitemapCreators(): Promise<Array<{ slug: string }>> {
  const rows = await selectRows(
    `
      SELECT slug
      FROM catalog_creators
      WHERE slug IS NOT NULL
      ORDER BY normalized_copyright
    `,
  )

  return rows.map(row => ({ slug: requiredString(row.slug) }))
}
