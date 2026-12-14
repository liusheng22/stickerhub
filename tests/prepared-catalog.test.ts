import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareCatalog } from '../scripts/prepare-catalog'
import { getAlbumPagePayload, getCreatorPagePayload, getHomePayload, listCreators, listSiteAlbumPage, listSitemapCreators } from '../server/utils/queries/stickers'
import { creatorSlug } from '../shared/utils/related'

const { selectRows } = vi.hoisted(() => ({ selectRows: vi.fn() }))
vi.mock('../server/utils/db', () => ({
  selectRows,
  selectOne: async (sql: string, params: Record<string, SQLInputValue> = {}) =>
    (await selectRows(sql, params))[0] ?? null,
}))

let database: DatabaseSync

beforeEach(() => {
  database = new DatabaseSync(':memory:')
  database.exec(`
    CREATE TABLE products (
      product_id TEXT PRIMARY KEY, pack_name TEXT, description TEXT,
      copyright TEXT, status INTEGER, attr INTEGER, price_text TEXT,
      icon_url TEXT, thumb_url TEXT, banner_url TEXT, version_a INTEGER, version_b INTEGER,
      detail_status TEXT, price TEXT, currency TEXT, use_limit TEXT,
      detail_reason TEXT, detail_version INTEGER
    );
    CREATE TABLE album_members (
      product_id TEXT, md5 TEXT, member_index INTEGER, PRIMARY KEY (product_id, md5)
    );
    CREATE VIEW app_album_members AS
    SELECT product_id, md5, member_index, NULL AS display_name, NULL AS caption,
      NULL AS attached_text, NULL AS cdn_url, NULL AS thumb_url
    FROM album_members;

    INSERT INTO products (product_id, pack_name, copyright, status, attr) VALUES
      ('a', '哈咪猫 01', 'Copyright © Alice', 1, 1),
      ('b', '哈咪猫 02', 'alice', 1, 1),
      ('c', '哈咪猫 03', 'Bob', 1, 1),
      ('d', '小熊猫', 'Bob', 0, 1),
      ('e', '哈咪猫 04', '腾讯', 0, 1),
      ('f', '小狐狸', '腾讯', 0, 1),
      ('g', '小企鹅', NULL, 0, 1);
    INSERT INTO album_members VALUES
      ('a', 'a1', 1), ('b', 'b1', 2), ('b', 'b2', 1),
      ('c', 'c1', 1), ('e', 'e1', 1);
  `)
  prepareCatalog(database)
  selectRows.mockImplementation(async (sql: string, params: Record<string, SQLInputValue> = {}) =>
    database.prepare(sql).all(params),
  )
})

afterEach(() => {
  selectRows.mockReset()
  database.close()
})

describe('prepared catalog', () => {
  it('keeps existing author links, totals, ordering and pagination', async () => {
    const slug = creatorSlug('Alice')!
    const firstPage = await listCreators({ limit: 1 })
    expect(firstPage.data).toEqual([
      { slug, name: 'Alice', albumCount: 2, stickerCount: 3, coverUrl: null },
    ])
    expect(firstPage.nextCursor).toBe('alice')
    expect((await listCreators({ cursor: 'alice', limit: 1 })).data.map(item => item.name)).toEqual(['Bob'])
    expect((await listCreators({ q: 'ALICE', limit: 2 })).data).toEqual(firstPage.data)
    expect(await listSitemapCreators()).toEqual([{ slug }, { slug: creatorSlug('Bob') }])
    expect(await getCreatorPagePayload('missing')).toBeNull()

    const creatorPage = await getCreatorPagePayload(slug)
    expect(creatorPage?.creator).toEqual(firstPage.data[0])
    expect(creatorPage?.albums.map(item => [item.productId, item.memberCount])).toEqual([['b', 2], ['a', 1]])
  })

  it('keeps recommendations ordered and deduplicated across sections', async () => {
    const page = await getAlbumPagePayload('a')
    expect(page?.members.map(member => member.md5)).toEqual(['a1'])
    expect(page?.relatedGroups.map(group => [group.reason, group.items.map(item => item.productId)])).toEqual([
      ['creator', ['b']],
      ['series', ['c', 'e']],
      ['fallback', ['d', 'f', 'g']],
    ])
  })

  it('can rebuild the derived data when the source changes', async () => {
    database.exec("INSERT INTO album_members VALUES ('b', 'b3', 3)")
    prepareCatalog(database)
    const page = await getCreatorPagePayload(creatorSlug('Alice')!)
    expect(page?.creator.stickerCount).toBe(4)
    expect(page?.albums[0]?.memberCount).toBe(3)
    expect(await getHomePayload()).toMatchObject({ albumCount: 7, stickerCount: 6 })
  })

  it('clamps album pages using the current catalog size', async () => {
    const page = await listSiteAlbumPage({ page: 50, limit: 3 })
    expect(page).toMatchObject({ page: 3, total: 7 })
    expect(page.data.map(album => album.productId)).toEqual(['g'])
    const search = await listSiteAlbumPage({ q: '哈咪猫', page: 50, limit: 3 })
    expect(search).toMatchObject({ page: 2, total: 4 })
    expect(search.data.map(album => album.productId)).toEqual(['e'])
  })
})
