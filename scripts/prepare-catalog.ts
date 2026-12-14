import { linkSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import type { RelatedAlbumReason } from '../shared/types/stickers'
import { creatorSlug, deriveSeriesKey, isPlatformPublisher, normalizeCopyright, stableOffset } from '../shared/utils/related.ts'

interface CatalogAlbum {
  product_id: string
  pack_name: string | null
  copyright: string | null
  status: number | null
  attr: number | null
  normalized_copyright: string | null
  member_count: number
}

// SQLite LIKE is case-insensitive for ASCII. Series keys are literal substrings.
function foldAscii(value: string) {
  return value.replace(/[A-Z]/g, letter => letter.toLowerCase())
}

export function prepareCatalog(database: DatabaseSync) {
  database.exec('BEGIN')
  try {
    database.exec(`
      DROP TABLE IF EXISTS catalog_related_albums;
      DROP TABLE IF EXISTS catalog_creators;
      DROP TABLE IF EXISTS catalog_album_stats;
      DROP TABLE IF EXISTS catalog_totals;

      CREATE TABLE catalog_album_stats (
        product_id TEXT PRIMARY KEY,
        normalized_copyright TEXT,
        member_count INTEGER NOT NULL
      ) WITHOUT ROWID;

      INSERT INTO catalog_album_stats
      SELECT p.product_id, LOWER(TRIM(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        p.copyright, 'Copyright ©', ''), 'Copyright', ''), '©', ''), '®', ''), '™', ''))),
        COALESCE(counts.member_count, 0)
      FROM products AS p
      LEFT JOIN (
        SELECT product_id, COUNT(*) AS member_count FROM album_members GROUP BY product_id
      ) AS counts ON counts.product_id = p.product_id;

      CREATE INDEX catalog_album_stats_by_creator
      ON catalog_album_stats (normalized_copyright, member_count DESC, product_id);

      CREATE TABLE catalog_totals (
        album_count INTEGER NOT NULL,
        sticker_count INTEGER NOT NULL
      );

      INSERT INTO catalog_totals
      SELECT COUNT(*), COALESCE(SUM(member_count), 0) FROM catalog_album_stats;

      CREATE TABLE catalog_creators (
        normalized_copyright TEXT PRIMARY KEY,
        creator_name TEXT NOT NULL,
        slug TEXT,
        album_count INTEGER NOT NULL,
        sticker_count INTEGER NOT NULL,
        cover_url TEXT
      ) WITHOUT ROWID;

      INSERT INTO catalog_creators (normalized_copyright, creator_name, album_count, sticker_count, cover_url)
      SELECT a.normalized_copyright,
        MIN(TRIM(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
          p.copyright, 'Copyright ©', ''), 'Copyright', ''), '©', ''), '®', ''), '™', ''))),
        COUNT(*), SUM(a.member_count),
        MAX(COALESCE(NULLIF(p.icon_url, ''), NULLIF(p.banner_url, ''), NULLIF(p.thumb_url, '')))
      FROM catalog_album_stats AS a
      JOIN products AS p ON p.product_id = a.product_id
      WHERE a.normalized_copyright != ''
        AND a.normalized_copyright NOT LIKE '%tencent%'
        AND a.normalized_copyright NOT LIKE '%wechat%'
        AND a.normalized_copyright NOT LIKE '%weixin%'
        AND a.normalized_copyright NOT LIKE '%腾讯%'
        AND a.normalized_copyright NOT LIKE '%微信%'
      GROUP BY a.normalized_copyright
      HAVING COUNT(*) >= 2;

      CREATE TABLE catalog_related_albums (
        product_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        reason TEXT NOT NULL CHECK (reason IN ('creator', 'series', 'fallback')),
        related_product_id TEXT NOT NULL,
        PRIMARY KEY (product_id, position)
      ) WITHOUT ROWID;
    `)

    const creators = database.prepare('SELECT normalized_copyright, creator_name FROM catalog_creators').all()
    const updateSlug = database.prepare('UPDATE catalog_creators SET slug = ? WHERE normalized_copyright = ?')
    for (const creator of creators) {
      updateSlug.run(creatorSlug(String(creator.creator_name)), creator.normalized_copyright)
    }
    database.exec('CREATE INDEX catalog_creators_by_slug ON catalog_creators (slug)')

    const albums = database.prepare(`
      SELECT p.product_id, p.pack_name, p.copyright, p.status, p.attr,
        a.normalized_copyright, a.member_count
      FROM products AS p
      JOIN catalog_album_stats AS a ON a.product_id = p.product_id
      ORDER BY p.product_id
    `).all() as unknown as CatalogAlbum[]

    const albumNames = albums.map(album => album.pack_name === null ? null : foldAscii(album.pack_name))
    const albumsByCreator = new Map<string, CatalogAlbum[]>()
    const albumsBySeries = new Map<string, CatalogAlbum[]>()
    for (const album of albums) {
      if (album.normalized_copyright) {
        const group = albumsByCreator.get(album.normalized_copyright) ?? []
        group.push(album)
        albumsByCreator.set(album.normalized_copyright, group)
      }
    }

    const insertRelated = database.prepare('INSERT INTO catalog_related_albums VALUES (?, ?, ?, ?)')
    let recommendations = 0
    for (const album of albums) {
      const selected = new Set([album.product_id])
      let position = 0

      function rank(candidates: CatalogAlbum[], limit: number) {
        const match = (value: number | null, target: number | null) => Number(target !== null && value === target)
        return candidates.filter(candidate => candidate !== album).sort((a, b) =>
          match(b.status, album.status) - match(a.status, album.status)
          || match(b.attr, album.attr) - match(a.attr, album.attr)
          || b.member_count - a.member_count,
        ).slice(0, limit)
      }

      function add(reason: RelatedAlbumReason, candidates: CatalogAlbum[]) {
        let count = 0
        for (const candidate of candidates) {
          if (selected.has(candidate.product_id)) continue
          selected.add(candidate.product_id)
          // Keep the original deduplication across sections, including candidates past the display limit.
          if (count++ < 4) insertRelated.run(album.product_id, position++, reason, candidate.product_id)
        }
      }

      const creator = normalizeCopyright(album.copyright)
      if (creator && !isPlatformPublisher(album.copyright)) {
        add('creator', rank(albumsByCreator.get(creator) ?? [], 8))
      }

      const series = deriveSeriesKey(album.pack_name ?? '')
      if (series) {
        const key = foldAscii(series)
        let candidates = albumsBySeries.get(key)
        if (!candidates) {
          candidates = albums.filter((_, index) => albumNames[index]?.includes(key))
          albumsBySeries.set(key, candidates)
        }
        add('series', rank(candidates, 12))
      }

      const offset = stableOffset(album.product_id, 240 - 20 + 1)
      const window = albums.slice(offset, offset + 20)
      if (window.filter(candidate => !selected.has(candidate.product_id)).length < 4) {
        window.push(...albums.slice(0, 20))
      }
      add('fallback', window)
      recommendations += position
    }

    database.exec('COMMIT')
    return { albums: albums.length, creators: creators.length, recommendations }
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2)
  if (!input || !output) throw new Error('Usage: node scripts/prepare-catalog.ts <source.db> <new-output.db>')

  const target = resolve(output)
  const tempDirectory = mkdtempSync(join(dirname(target), '.prepare-catalog-'))
  const temp = join(tempDirectory, 'snapshot.db')
  try {
    const source = new DatabaseSync(resolve(input), { readOnly: true })
    try {
      source.prepare('VACUUM INTO ?').run(temp)
    } finally {
      source.close()
    }

    const database = new DatabaseSync(temp)
    try {
      console.log(prepareCatalog(database))
      // Turso's SQLite file import requires WAL mode.
      database.exec('PRAGMA journal_mode = WAL')
    } finally {
      database.close()
    }
    linkSync(temp, target)
    console.log(`Prepared catalog: ${target}`)
  } finally {
    rmSync(tempDirectory, { recursive: true, force: true })
  }
}
