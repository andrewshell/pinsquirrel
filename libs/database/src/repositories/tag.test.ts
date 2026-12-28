import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest'
import { drizzle } from 'drizzle-orm/mysql2'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import type { Pool } from 'mysql2/promise'
import { insertPin } from '../test-fixtures.js'
import { DrizzleTagRepository } from './tag.js'
import { DrizzleUserRepository } from './user.js'
import type { User } from '@pinsquirrel/domain'

describe('DrizzleTagRepository - Integration Tests', () => {
  let testDb: MySql2Database
  let testPool: Pool
  let tagRepository: DrizzleTagRepository
  let userRepository: DrizzleUserRepository
  let testUser: User

  const TEST_DATABASE_URL =
    process.env.TEST_DATABASE_URL ||
    'mysql://pinsquirrel:pinsquirrel@localhost:3306/pinsquirrel_test?allowPublicKeyRetrieval=true'

  beforeAll(() => {
    testPool = mysql.createPool(TEST_DATABASE_URL)

    testDb = drizzle({ client: testPool })

    userRepository = new DrizzleUserRepository(testDb)
    tagRepository = new DrizzleTagRepository(testDb)
  })

  afterAll(async () => {
    await testPool.end()
  })

  beforeEach(async () => {
    await testPool.query('DELETE FROM pins_tags')
    await testPool.query('DELETE FROM pins')
    await testPool.query('DELETE FROM password_reset_tokens')
    await testPool.query('DELETE FROM sessions')
    await testPool.query('DELETE FROM tags')
    await testPool.query('DELETE FROM user_roles')
    await testPool.query('DELETE FROM users')

    testUser = await userRepository.create({
      username: `testuser-${crypto.randomUUID().slice(0, 8)}`,
      passwordHash: 'hashed_password',
      emailHash: 'hashed_email',
    })
  })

  describe('findById', () => {
    it('should find tag by id', async () => {
      const testTagId = crypto.randomUUID()

      await testPool.query(
        `
        INSERT INTO tags (id, user_id, name, created_at, updated_at)
        VALUES (?, ?, 'test-tag', '2023-01-01T00:00:00', '2023-01-01T00:00:00')
      `,
        [testTagId, testUser.id]
      )

      const result = await tagRepository.findById(testTagId)

      expect(result).not.toBeNull()
      expect(result!.id).toBe(testTagId)
      expect(result!.userId).toBe(testUser.id)
      expect(result!.name).toBe('test-tag')
    })

    it('should return null when tag not found', async () => {
      const result = await tagRepository.findById('nonexistent')
      expect(result).toBeNull()
    })
  })

  describe('findByUserId', () => {
    it('should find all tags for a user', async () => {
      const otherUser = await userRepository.create({
        username: `otheruser-${crypto.randomUUID().slice(0, 8)}`,
        passwordHash: 'password',
        emailHash: 'other_hashed_email',
      })

      const tag1Id = crypto.randomUUID()
      const tag2Id = crypto.randomUUID()
      const tag3Id = crypto.randomUUID()

      await testPool.query(
        `
        INSERT INTO tags (id, user_id, name, created_at, updated_at) VALUES
        (?, ?, 'tag1', '2023-01-01T00:00:00', '2023-01-01T00:00:00'),
        (?, ?, 'tag2', '2023-01-02T00:00:00', '2023-01-02T00:00:00')
      `,
        [tag1Id, testUser.id, tag2Id, testUser.id]
      )

      await testPool.query(
        `
        INSERT INTO tags (id, user_id, name, created_at, updated_at) VALUES
        (?, ?, 'tag3', '2023-01-03T00:00:00', '2023-01-03T00:00:00')
      `,
        [tag3Id, otherUser.id]
      )

      const result = await tagRepository.findByUserId(testUser.id)

      expect(result).toHaveLength(2)
      expect(result.find(t => t.name === 'tag1')).toBeDefined()
      expect(result.find(t => t.name === 'tag2')).toBeDefined()
      expect(result.find(t => t.name === 'tag3')).toBeUndefined()
    })

    it('should return empty array when user has no tags', async () => {
      const result = await tagRepository.findByUserId(testUser.id)
      expect(result).toEqual([])
    })
  })

  describe('findByUserIdAndName', () => {
    it('should find tag by user and name', async () => {
      const tagId = crypto.randomUUID()
      const tagName = `specific-tag-${crypto.randomUUID().slice(0, 8)}`

      await testPool.query(
        `
        INSERT INTO tags (id, user_id, name, created_at, updated_at)
        VALUES (?, ?, ?, '2023-01-01T00:00:00', '2023-01-01T00:00:00')
      `,
        [tagId, testUser.id, tagName]
      )

      const result = await tagRepository.findByUserIdAndName(
        testUser.id,
        tagName
      )

      expect(result).not.toBeNull()
      expect(result!.name).toBe(tagName)
    })

    it('should return null when tag not found', async () => {
      const result = await tagRepository.findByUserIdAndName(
        testUser.id,
        'nonexistent'
      )
      expect(result).toBeNull()
    })

    it('should not find tag from different user', async () => {
      const otherUser = await userRepository.create({
        username: `otheruser-${crypto.randomUUID().slice(0, 8)}`,
        passwordHash: 'password',
        emailHash: 'other_hashed_email',
      })

      const tagId = crypto.randomUUID()
      const tagName = `shared-name-${crypto.randomUUID().slice(0, 8)}`

      await testPool.query(
        `
        INSERT INTO tags (id, user_id, name, created_at, updated_at)
        VALUES (?, ?, ?, '2023-01-01T00:00:00', '2023-01-01T00:00:00')
      `,
        [tagId, otherUser.id, tagName]
      )

      const result = await tagRepository.findByUserIdAndName(
        testUser.id,
        tagName
      )
      expect(result).toBeNull()
    })

    it('should find tag by case-insensitive name search', async () => {
      const tagId = crypto.randomUUID()
      const tagName = `mixed-case-tag-${crypto.randomUUID().slice(0, 8)}`

      await testPool.query(
        `
        INSERT INTO tags (id, user_id, name, created_at, updated_at)
        VALUES (?, ?, ?, '2023-01-01T00:00:00', '2023-01-01T00:00:00')
      `,
        [tagId, testUser.id, tagName.toLowerCase()]
      )

      const result = await tagRepository.findByUserIdAndName(
        testUser.id,
        tagName.toUpperCase()
      )

      expect(result).not.toBeNull()
      expect(result!.name).toBe(tagName.toLowerCase())
    })
  })

  describe('fetchOrCreateByNames', () => {
    it('should create new tags when they do not exist', async () => {
      const result = await tagRepository.fetchOrCreateByNames(testUser.id, [
        'new-tag-1',
        'new-tag-2',
      ])

      expect(result).toHaveLength(2)
      expect(result.find(t => t.name === 'new-tag-1')).toBeDefined()
      expect(result.find(t => t.name === 'new-tag-2')).toBeDefined()

      const saved1 = await tagRepository.findByUserIdAndName(
        testUser.id,
        'new-tag-1'
      )
      const saved2 = await tagRepository.findByUserIdAndName(
        testUser.id,
        'new-tag-2'
      )
      expect(saved1).not.toBeNull()
      expect(saved2).not.toBeNull()
    })

    it('should return existing tags without creating duplicates', async () => {
      const existing = await tagRepository.create({
        userId: testUser.id,
        name: 'existing-tag',
      })

      const result = await tagRepository.fetchOrCreateByNames(testUser.id, [
        'existing-tag',
        'new-tag',
      ])

      expect(result).toHaveLength(2)

      const existingResult = result.find(t => t.name === 'existing-tag')
      const newResult = result.find(t => t.name === 'new-tag')

      expect(existingResult).toBeDefined()
      expect(existingResult!.id).toBe(existing.id)
      expect(newResult).toBeDefined()

      const allTags = await tagRepository.findByUserId(testUser.id)
      expect(allTags).toHaveLength(2)
    })

    it('should handle empty array', async () => {
      const result = await tagRepository.fetchOrCreateByNames(testUser.id, [])
      expect(result).toEqual([])
    })

    it('should handle duplicate names in input', async () => {
      const result = await tagRepository.fetchOrCreateByNames(testUser.id, [
        'tag1',
        'tag1',
        'tag2',
      ])

      expect(result).toHaveLength(2)
      expect(result.find(t => t.name === 'tag1')).toBeDefined()
      expect(result.find(t => t.name === 'tag2')).toBeDefined()
    })

    it('should resolve concurrent creates of the same new name to one tag', async () => {
      // Two writers (browser + extension/API) saving the same new tag at the
      // same time both see "not there" and both insert. The loser of the race
      // must re-read the winner's row, not blow up on a duplicate key.
      const [first, second] = await Promise.all([
        tagRepository.fetchOrCreateByNames(testUser.id, ['race-tag']),
        tagRepository.fetchOrCreateByNames(testUser.id, ['race-tag']),
      ])

      expect(first).toHaveLength(1)
      expect(second).toHaveLength(1)
      expect(first[0].id).toBe(second[0].id)

      const allTags = await tagRepository.findByUserId(testUser.id)
      expect(allTags).toHaveLength(1)
    })
  })

  describe('create', () => {
    it('should create tag', async () => {
      const createData = {
        userId: testUser.id,
        name: 'new-tag',
      }

      const result = await tagRepository.create(createData)

      expect(result.userId).toBe(testUser.id)
      expect(result.name).toBe('new-tag')
      expect(result.id).toBeDefined()
      expect(result.createdAt).toBeInstanceOf(Date)
      expect(result.updatedAt).toBeInstanceOf(Date)

      const saved = await tagRepository.findById(result.id)
      expect(saved).toEqual(result)
    })

    it('should create tag with normalized lowercase name', async () => {
      const createData = {
        userId: testUser.id,
        name: 'UPPERCASE-Tag',
      }
      const result = await tagRepository.create(createData)
      expect(result.name).toBe('uppercase-tag')
    })
  })

  describe('update', () => {
    let existingTagId: string

    beforeEach(async () => {
      const tag = await tagRepository.create({
        userId: testUser.id,
        name: 'original-name',
      })
      existingTagId = tag.id
    })

    it('should update tag name', async () => {
      const updateData = {
        id: existingTagId,
        userId: testUser.id,
        name: 'updated-name',
      }

      const result = await tagRepository.update(existingTagId, updateData)

      expect(result).not.toBeNull()
      expect(result!.name).toBe('updated-name')

      const updated = await tagRepository.findById(existingTagId)
      expect(updated!.name).toBe('updated-name')
    })

    it('should update only updatedAt when no fields provided', async () => {
      // Backdate the row rather than sleeping. The claim is that `update`
      // writes a fresh timestamp; a 10ms nap only made the two values likely
      // to differ, and left the suite slower for it.
      await testPool.query('UPDATE tags SET updated_at = ? WHERE id = ?', [
        new Date(Date.now() - 60_000),
        existingTagId,
      ])

      const originalTag = await tagRepository.findById(existingTagId)
      const updateData = {
        id: existingTagId,
        userId: testUser.id,
        name: originalTag!.name,
      }

      const result = await tagRepository.update(existingTagId, updateData)

      expect(result!.name).toBe(originalTag!.name)
      expect(result!.updatedAt.getTime()).toBeGreaterThan(
        originalTag!.updatedAt.getTime()
      )
    })

    it('should return null when tag not found', async () => {
      const result = await tagRepository.update('nonexistent-id', {
        id: 'nonexistent-id',
        userId: testUser.id,
        name: 'new-name',
      })
      expect(result).toBeNull()
    })
  })

  describe('delete', () => {
    it('should delete tag and return true', async () => {
      const tag = await tagRepository.create({
        userId: testUser.id,
        name: 'tag-to-delete',
      })

      const result = await tagRepository.delete(tag.id)

      expect(result).toBe(true)

      const deleted = await tagRepository.findById(tag.id)
      expect(deleted).toBeNull()
    })

    it('should return false when tag does not exist', async () => {
      const result = await tagRepository.delete('nonexistent-id')
      expect(result).toBe(false)
    })
  })
  describe('findByUserIdWithPinCount', () => {
    it('should return tags with pin counts', async () => {
      const tag1 = await tagRepository.create({
        userId: testUser.id,
        name: 'tag1',
      })
      const tag2 = await tagRepository.create({
        userId: testUser.id,
        name: 'tag2',
      })
      const tag3 = await tagRepository.create({
        userId: testUser.id,
        name: 'tag3',
      })

      for (const n of [1, 2, 3, 4]) {
        await insertPin(testPool, {
          id: `pin${n}`,
          userId: testUser.id,
          url: `https://example.com/${n}`,
          title: `Pin ${n}`,
        })
      }

      await testPool.query(
        `
        INSERT INTO pins_tags (pin_id, tag_id) VALUES
        ('pin1', ?),
        ('pin2', ?),
        ('pin3', ?),
        ('pin1', ?),
        ('pin2', ?),
        ('pin4', ?)
      `,
        [tag1.id, tag1.id, tag1.id, tag2.id, tag2.id, tag3.id]
      )

      const result = await tagRepository.findByUserIdWithPinCount(testUser.id)

      expect(result).toHaveLength(3)
      expect(result[0].name).toBe('tag1')
      expect(result[1].name).toBe('tag2')
      expect(result[2].name).toBe('tag3')
      expect(result[0].pinCount).toBe(3)
      expect(result[1].pinCount).toBe(2)
      expect(result[2].pinCount).toBe(1)
    })

    it('should return tags with zero pin count when no pins associated', async () => {
      await tagRepository.create({ userId: testUser.id, name: 'lonely-tag' })

      const result = await tagRepository.findByUserIdWithPinCount(testUser.id)

      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('lonely-tag')
      expect(result[0].pinCount).toBe(0)
    })

    it('should return empty array when user has no tags', async () => {
      const result = await tagRepository.findByUserIdWithPinCount(testUser.id)
      expect(result).toHaveLength(0)
    })

    it('should only return tags for the specified user', async () => {
      const otherUser = await userRepository.create({
        username: `otheruser-${crypto.randomUUID().slice(0, 8)}`,
        passwordHash: 'hashed_password',
        emailHash: 'other@example.com',
      })

      await tagRepository.create({ userId: testUser.id, name: 'user1-tag' })
      await tagRepository.create({ userId: otherUser.id, name: 'user2-tag' })

      const result = await tagRepository.findByUserIdWithPinCount(testUser.id)

      expect(result).toHaveLength(1)
      expect(result[0].name).toBe('user1-tag')
      expect(result[0].userId).toBe(testUser.id)
    })
  })

  describe('mergeTags', () => {
    it('should merge multiple tags into destination tag', async () => {
      const sourceTag1 = await tagRepository.create({
        userId: testUser.id,
        name: 'source-tag-1',
      })
      const sourceTag2 = await tagRepository.create({
        userId: testUser.id,
        name: 'source-tag-2',
      })
      const destinationTag = await tagRepository.create({
        userId: testUser.id,
        name: 'destination-tag',
      })

      const pin1Id = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example1.com',
        title: 'Pin 1',
        description: 'Description 1',
        createdAt: '2023-01-01T00:00:00',
      })
      const pin2Id = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example2.com',
        title: 'Pin 2',
        description: 'Description 2',
        createdAt: '2023-01-02T00:00:00',
      })
      const pin3Id = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example3.com',
        title: 'Pin 3',
        description: 'Description 3',
        createdAt: '2023-01-03T00:00:00',
      })

      await testPool.query(
        `
        INSERT INTO pins_tags (pin_id, tag_id) VALUES
        (?, ?),
        (?, ?),
        (?, ?),
        (?, ?)
      `,
        [
          pin1Id,
          sourceTag1.id,
          pin1Id,
          sourceTag2.id,
          pin2Id,
          sourceTag1.id,
          pin3Id,
          sourceTag2.id,
        ]
      )

      await tagRepository.mergeTags(
        testUser.id,
        [sourceTag1.id, sourceTag2.id],
        destinationTag.id
      )

      const [pinTagRows] = await testPool.query(
        'SELECT pin_id, tag_id FROM pins_tags WHERE tag_id = ? ORDER BY pin_id',
        [destinationTag.id]
      )

      expect(pinTagRows).toHaveLength(3)
      const pinIds = (pinTagRows as { pin_id: string }[]).map(r => r.pin_id)
      expect(pinIds).toEqual(expect.arrayContaining([pin1Id, pin2Id, pin3Id]))

      const [sourceTagRows] = await testPool.query(
        'SELECT pin_id FROM pins_tags WHERE tag_id IN (?, ?)',
        [sourceTag1.id, sourceTag2.id]
      )

      expect(sourceTagRows).toHaveLength(0)

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(1)
      expect(remainingTags[0].id).toBe(destinationTag.id)
    })

    it('should handle pins that already have destination tag', async () => {
      const sourceTag = await tagRepository.create({
        userId: testUser.id,
        name: 'source-tag',
      })
      const destinationTag = await tagRepository.create({
        userId: testUser.id,
        name: 'destination-tag',
      })

      const pinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example.com',
        title: 'Pin 1',
        description: 'Description 1',
        createdAt: '2023-01-01T00:00:00',
      })

      await testPool.query(
        `
        INSERT INTO pins_tags (pin_id, tag_id) VALUES
        (?, ?),
        (?, ?)
      `,
        [pinId, sourceTag.id, pinId, destinationTag.id]
      )

      await tagRepository.mergeTags(
        testUser.id,
        [sourceTag.id],
        destinationTag.id
      )

      const [pinTagRows] = await testPool.query(
        'SELECT tag_id FROM pins_tags WHERE pin_id = ?',
        [pinId]
      )

      expect(pinTagRows).toHaveLength(1)
      expect((pinTagRows as { tag_id: string }[])[0].tag_id).toBe(
        destinationTag.id
      )

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(1)
      expect(remainingTags[0].id).toBe(destinationTag.id)
    })

    it('should not duplicate a pin that carries several source tags and the destination', async () => {
      const sourceTag1 = await tagRepository.create({
        userId: testUser.id,
        name: 'source-tag-1',
      })
      const sourceTag2 = await tagRepository.create({
        userId: testUser.id,
        name: 'source-tag-2',
      })
      const destinationTag = await tagRepository.create({
        userId: testUser.id,
        name: 'destination-tag',
      })

      const bothAndDestPinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example1.com',
        title: 'Pin 1',
        createdAt: '2023-01-01T00:00:00',
      })
      const sourceOnlyPinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example2.com',
        title: 'Pin 2',
        createdAt: '2023-01-02T00:00:00',
      })
      const destOnlyPinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example3.com',
        title: 'Pin 3',
        createdAt: '2023-01-03T00:00:00',
      })

      await testPool.query(
        `
        INSERT INTO pins_tags (pin_id, tag_id) VALUES
        (?, ?), (?, ?), (?, ?), (?, ?), (?, ?)
      `,
        [
          bothAndDestPinId,
          sourceTag1.id,
          bothAndDestPinId,
          sourceTag2.id,
          bothAndDestPinId,
          destinationTag.id,
          sourceOnlyPinId,
          sourceTag1.id,
          destOnlyPinId,
          destinationTag.id,
        ]
      )

      await tagRepository.mergeTags(
        testUser.id,
        [sourceTag1.id, sourceTag2.id],
        destinationTag.id
      )

      const [rows] = await testPool.query(
        'SELECT pin_id, tag_id FROM pins_tags ORDER BY pin_id'
      )
      const links = rows as { pin_id: string; tag_id: string }[]

      expect(links).toHaveLength(3)
      expect(links.every(l => l.tag_id === destinationTag.id)).toBe(true)
      expect(links.map(l => l.pin_id).sort()).toEqual(
        [bothAndDestPinId, sourceOnlyPinId, destOnlyPinId].sort()
      )

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(1)
      expect(remainingTags[0].id).toBe(destinationTag.id)
    })

    it('should throw error if source tags are empty', async () => {
      const destinationTag = await tagRepository.create({
        userId: testUser.id,
        name: 'destination-tag',
      })

      await expect(
        tagRepository.mergeTags(testUser.id, [], destinationTag.id)
      ).rejects.toThrow('Source tag IDs cannot be empty')
    })

    it('should throw error if destination tag is in source tags', async () => {
      const tag1 = await tagRepository.create({
        userId: testUser.id,
        name: 'tag-1',
      })
      const tag2 = await tagRepository.create({
        userId: testUser.id,
        name: 'tag-2',
      })

      await expect(
        tagRepository.mergeTags(testUser.id, [tag1.id, tag2.id], tag1.id)
      ).rejects.toThrow('Destination tag cannot be one of the source tags')
    })

    it('should throw error if tag does not exist or does not belong to user', async () => {
      const otherUser = await userRepository.create({
        username: `otheruser-${crypto.randomUUID().slice(0, 8)}`,
        passwordHash: 'hashed_password',
        emailHash: 'other@example.com',
      })

      const otherUserTag = await tagRepository.create({
        userId: otherUser.id,
        name: 'other-user-tag',
      })
      const testUserTag = await tagRepository.create({
        userId: testUser.id,
        name: 'test-user-tag',
      })

      await expect(
        tagRepository.mergeTags(testUser.id, [otherUserTag.id], testUserTag.id)
      ).rejects.toThrow(
        `Tag with ID ${otherUserTag.id} not found or does not belong to user`
      )

      const nonexistentTagId = crypto.randomUUID()
      await expect(
        tagRepository.mergeTags(testUser.id, [testUserTag.id], nonexistentTagId)
      ).rejects.toThrow(
        `Tag with ID ${nonexistentTagId} not found or does not belong to user`
      )
    })

    it('should keep source tag if it has other pin associations not being merged', async () => {
      const sourceTag = await tagRepository.create({
        userId: testUser.id,
        name: 'source-tag',
      })
      const destinationTag = await tagRepository.create({
        userId: testUser.id,
        name: 'destination-tag',
      })
      const unrelatedTag = await tagRepository.create({
        userId: testUser.id,
        name: 'unrelated-tag',
      })

      const pin1Id = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example1.com',
        title: 'Pin 1',
        description: 'Description 1',
        createdAt: '2023-01-01T00:00:00',
      })
      const pin2Id = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example2.com',
        title: 'Pin 2',
        description: 'Description 2',
        createdAt: '2023-01-02T00:00:00',
      })

      await testPool.query(
        `
        INSERT INTO pins_tags (pin_id, tag_id) VALUES
        (?, ?),
        (?, ?),
        (?, ?)
      `,
        [pin1Id, sourceTag.id, pin2Id, sourceTag.id, pin2Id, unrelatedTag.id]
      )

      await tagRepository.mergeTags(
        testUser.id,
        [sourceTag.id],
        destinationTag.id
      )

      const [destTagRows] = await testPool.query(
        'SELECT pin_id FROM pins_tags WHERE tag_id = ? ORDER BY pin_id',
        [destinationTag.id]
      )

      expect(destTagRows).toHaveLength(2)
      const pinIds = (destTagRows as { pin_id: string }[]).map(r => r.pin_id)
      expect(pinIds).toEqual(expect.arrayContaining([pin1Id, pin2Id]))

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(2)
      expect(remainingTags.find(t => t.id === destinationTag.id)).toBeDefined()
      expect(remainingTags.find(t => t.id === unrelatedTag.id)).toBeDefined()
      expect(remainingTags.find(t => t.id === sourceTag.id)).toBeUndefined()

      const [pin2Rows] = await testPool.query(
        'SELECT tag_id FROM pins_tags WHERE pin_id = ?',
        [pin2Id]
      )

      expect(pin2Rows).toHaveLength(2)
      const tagIds = (pin2Rows as { tag_id: string }[]).map(r => r.tag_id)
      expect(tagIds).toEqual(
        expect.arrayContaining([destinationTag.id, unrelatedTag.id])
      )
    })
  })

  describe('searchByName', () => {
    it('matches any single term, and the terms run together', async () => {
      // `jesse elder` is one person written three ways: two tags carry one
      // word each, and a third carries both with no separator. All three are
      // relevant; a tag about neither is not.
      for (const name of ['jesse', 'elder-stuff', 'jesseelder', 'unrelated']) {
        await tagRepository.create({ userId: testUser.id, name })
      }

      const results = await tagRepository.searchByName(
        testUser.id,
        'jesse elder'
      )

      expect(results.map(t => t.name)).toEqual([
        'elder-stuff',
        'jesse',
        'jesseelder',
      ])
    })

    it('matches a term anywhere inside the name', async () => {
      await tagRepository.create({ userId: testUser.id, name: 'wood-elder' })
      await tagRepository.create({ userId: testUser.id, name: 'nothing' })

      const results = await tagRepository.searchByName(testUser.id, 'elder')

      expect(results.map(t => t.name)).toEqual(['wood-elder'])
    })

    it('returns nothing for a whitespace-only search', async () => {
      await tagRepository.create({ userId: testUser.id, name: 'jesse' })

      await expect(
        tagRepository.searchByName(testUser.id, '   ')
      ).resolves.toEqual([])
      await expect(
        tagRepository.searchByName(testUser.id, '')
      ).resolves.toEqual([])
    })

    it('never returns another user’s tags', async () => {
      const otherUser = await userRepository.create({
        username: `other-${crypto.randomUUID().slice(0, 8)}`,
        passwordHash: 'hashed_password',
        emailHash: 'other_email_hash',
      })
      await tagRepository.create({ userId: otherUser.id, name: 'jesse' })
      await tagRepository.create({ userId: testUser.id, name: 'jesseelder' })

      const results = await tagRepository.searchByName(testUser.id, 'jesse')

      expect(results.map(t => t.name)).toEqual(['jesseelder'])
    })

    it('treats LIKE wildcards as literal characters', async () => {
      await tagRepository.create({ userId: testUser.id, name: 'a_c' })
      await tagRepository.create({ userId: testUser.id, name: 'abc' })

      const results = await tagRepository.searchByName(testUser.id, 'a_c')

      expect(results.map(t => t.name)).toEqual(['a_c'])
    })
  })

  describe('deleteTagsWithNoPins', () => {
    it('should delete tags with no pin associations', async () => {
      const tagWithPins = await tagRepository.create({
        userId: testUser.id,
        name: 'tag-with-pins',
      })
      await tagRepository.create({ userId: testUser.id, name: 'empty-tag-1' })
      await tagRepository.create({ userId: testUser.id, name: 'empty-tag-2' })

      const pinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example.com',
        title: 'Test Pin',
        description: 'Description',
        createdAt: '2023-01-01T00:00:00',
      })

      await testPool.query(
        'INSERT INTO pins_tags (pin_id, tag_id) VALUES (?, ?)',
        [pinId, tagWithPins.id]
      )

      const allTagsBefore = await tagRepository.findByUserId(testUser.id)
      expect(allTagsBefore).toHaveLength(3)

      const deletedCount = await tagRepository.deleteTagsWithNoPins(testUser.id)

      expect(deletedCount).toBe(2)

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(1)
      expect(remainingTags[0].id).toBe(tagWithPins.id)
      expect(remainingTags[0].name).toBe('tag-with-pins')
    })

    it('should return 0 when no tags need deletion', async () => {
      const tag = await tagRepository.create({
        userId: testUser.id,
        name: 'tag-with-pins',
      })

      const pinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example.com',
        title: 'Test Pin',
        description: 'Description',
        createdAt: '2023-01-01T00:00:00',
      })

      await testPool.query(
        'INSERT INTO pins_tags (pin_id, tag_id) VALUES (?, ?)',
        [pinId, tag.id]
      )

      const deletedCount = await tagRepository.deleteTagsWithNoPins(testUser.id)

      expect(deletedCount).toBe(0)

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(1)
      expect(remainingTags[0].id).toBe(tag.id)
    })

    it('should return 0 when user has no tags', async () => {
      const deletedCount = await tagRepository.deleteTagsWithNoPins(testUser.id)
      expect(deletedCount).toBe(0)
    })

    it('should only delete tags belonging to specified user', async () => {
      const otherUser = await userRepository.create({
        username: `otheruser-${crypto.randomUUID().slice(0, 8)}`,
        passwordHash: 'hashed_password',
        emailHash: 'other@example.com',
      })

      await tagRepository.create({
        userId: testUser.id,
        name: 'test-user-empty-tag',
      })
      const otherUserEmptyTag = await tagRepository.create({
        userId: otherUser.id,
        name: 'other-user-empty-tag',
      })

      const deletedCount = await tagRepository.deleteTagsWithNoPins(testUser.id)

      expect(deletedCount).toBe(1)

      const testUserTags = await tagRepository.findByUserId(testUser.id)
      expect(testUserTags).toHaveLength(0)

      const otherUserTags = await tagRepository.findByUserId(otherUser.id)
      expect(otherUserTags).toHaveLength(1)
      expect(otherUserTags[0].id).toBe(otherUserEmptyTag.id)
    })

    it('should handle tags that lose all pins during transaction', async () => {
      const tag = await tagRepository.create({
        userId: testUser.id,
        name: 'tag-that-will-be-emptied',
      })

      const pinId = await insertPin(testPool, {
        userId: testUser.id,
        url: 'https://example.com',
        title: 'Test Pin',
        description: 'Description',
        createdAt: '2023-01-01T00:00:00',
      })

      await testPool.query(
        'INSERT INTO pins_tags (pin_id, tag_id) VALUES (?, ?)',
        [pinId, tag.id]
      )

      await testPool.query('DELETE FROM pins_tags WHERE tag_id = ?', [tag.id])

      const deletedCount = await tagRepository.deleteTagsWithNoPins(testUser.id)

      expect(deletedCount).toBe(1)

      const remainingTags = await tagRepository.findByUserId(testUser.id)
      expect(remainingTags).toHaveLength(0)
    })
  })
})
