import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest'
import { drizzle } from 'drizzle-orm/mysql2'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import type { Pool } from 'mysql2/promise'
import { insertUser } from '../test-fixtures.js'
import { DrizzleSessionRepository } from './session.js'
import type { CreateSessionData } from '@pinsquirrel/domain'

describe('DrizzleSessionRepository - Integration Tests', () => {
  let testDb: MySql2Database
  let testPool: Pool
  let repository: DrizzleSessionRepository

  const TEST_DATABASE_URL =
    process.env.TEST_DATABASE_URL ||
    'mysql://pinsquirrel:pinsquirrel@localhost:3306/pinsquirrel_test?allowPublicKeyRetrieval=true'

  beforeAll(() => {
    testPool = mysql.createPool(TEST_DATABASE_URL)

    testDb = drizzle({ client: testPool })
  })

  afterAll(async () => {
    await testPool.end()
  })

  beforeEach(async () => {
    repository = new DrizzleSessionRepository(testDb)

    await testPool.query('DELETE FROM pins_tags')
    await testPool.query('DELETE FROM pins')
    await testPool.query('DELETE FROM password_reset_tokens')
    await testPool.query('DELETE FROM sessions')
    await testPool.query('DELETE FROM tags')
    await testPool.query('DELETE FROM user_roles')
    await testPool.query('DELETE FROM users')
  })

  describe('create', () => {
    it('should create a session', async () => {
      const { id: userId } = await insertUser(testPool)

      const sessionData: CreateSessionData = {
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }

      const result = await repository.create(sessionData)

      expect(result).toMatchObject({
        userId,
        data: null,
      })
      expect(result.id).toBeDefined()
      expect(result.createdAt).toBeInstanceOf(Date)
      expect(result.expiresAt).toBeInstanceOf(Date)
    })

    it('should create a session with data', async () => {
      const { id: userId } = await insertUser(testPool)

      const sessionData: CreateSessionData = {
        id: crypto.randomUUID(),
        userId,
        data: { flash: { success: 'Welcome!' }, theme: 'dark' },
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }

      const result = await repository.create(sessionData)

      expect(result.data).toEqual({
        flash: { success: 'Welcome!' },
        theme: 'dark',
      })
    })

    it('should throw error when creating session for non-existent user', async () => {
      const sessionData: CreateSessionData = {
        id: crypto.randomUUID(),
        userId: 'non-existent-user',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }

      await expect(repository.create(sessionData)).rejects.toThrow()
    })
  })

  describe('findById', () => {
    it('should find session by id', async () => {
      const { id: userId } = await insertUser(testPool)

      const sessionId = crypto.randomUUID()
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

      await testPool.query(
        `
        INSERT INTO sessions (id, user_id, data, expires_at, created_at)
        VALUES (?, ?, NULL, ?, NOW())
      `,
        [sessionId, userId, expiresAt]
      )

      const result = await repository.findById(sessionId)

      expect(result).toMatchObject({
        id: sessionId,
        userId,
        data: null,
      })
      expect(result?.expiresAt).toBeInstanceOf(Date)
    })

    it('should return null for non-existent session', async () => {
      const result = await repository.findById('non-existent-id')
      expect(result).toBeNull()
    })
  })

  describe('findByUserId', () => {
    it('should find all sessions for a user', async () => {
      const { id: userId } = await insertUser(testPool)

      await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      })

      const result = await repository.findByUserId(userId)

      expect(result).toHaveLength(2)
    })

    it('should return empty array for user with no sessions', async () => {
      const result = await repository.findByUserId('non-existent-user')
      expect(result).toEqual([])
    })
  })

  describe('patchData', () => {
    async function sessionWith(data: Record<string, unknown> | null) {
      const { id: userId } = await insertUser(testPool)
      return repository.create({
        id: crypto.randomUUID(),
        userId,
        data,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
    }

    it('sets and removes the named keys and leaves the rest as stored', async () => {
      const session = await sessionWith({
        userId: 'u1',
        privateUnlockedAt: 1,
        flash: { type: 'success', message: 'old' },
      })
      await repository.update(session.id, {
        data: { userId: 'u1', privateUnlockedAt: 2, keepSignedIn: true },
      })

      await repository.patchData(session.id, {
        set: { flash: { type: 'error', message: 'new' } },
        unset: ['keepSignedIn'],
      })

      expect((await repository.findById(session.id))?.data).toEqual({
        userId: 'u1',
        privateUnlockedAt: 2,
        flash: { type: 'error', message: 'new' },
      })
    })

    it('starts from an empty object when the session has no data', async () => {
      const session = await sessionWith(null)

      await repository.patchData(session.id, {
        set: { privateUnlockedAt: 5 },
        unset: ['flash'],
      })

      expect((await repository.findById(session.id))?.data).toEqual({
        privateUnlockedAt: 5,
      })
    })
  })

  describe('update', () => {
    it('should update session data', async () => {
      const { id: userId } = await insertUser(testPool)

      const session = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      const updatedSession = await repository.update(session.id, {
        data: { flash: { error: 'Invalid credentials' } },
      })

      expect(updatedSession?.data).toEqual({
        flash: { error: 'Invalid credentials' },
      })
    })

    it('should update session expiresAt', async () => {
      const { id: userId } = await insertUser(testPool)

      const session = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      const newExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000)
      const updatedSession = await repository.update(session.id, {
        expiresAt: newExpiresAt,
      })

      expect(updatedSession?.expiresAt.getTime()).toBe(newExpiresAt.getTime())
    })

    it('should return null for non-existent session', async () => {
      const result = await repository.update('non-existent-id', {
        data: { foo: 'bar' },
      })
      expect(result).toBeNull()
    })
  })

  describe('delete', () => {
    it('should delete a specific session by id', async () => {
      const { id: userId } = await insertUser(testPool)

      const session = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      const deleteResult = await repository.delete(session.id)
      expect(deleteResult).toBe(true)

      const findResult = await repository.findById(session.id)
      expect(findResult).toBeNull()
    })

    it('should return false when deleting non-existent session', async () => {
      const result = await repository.delete('non-existent-id')
      expect(result).toBe(false)
    })
  })

  describe('deleteByUserId', () => {
    it('should delete all sessions for a user', async () => {
      const { id: userId } = await insertUser(testPool)

      await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      })

      const result = await repository.deleteByUserId(userId)
      expect(result).toBe(true)

      const remainingSessions = await repository.findByUserId(userId)
      expect(remainingSessions).toHaveLength(0)
    })

    it('should return false for user with no sessions', async () => {
      const result = await repository.deleteByUserId('non-existent-user')
      expect(result).toBe(false)
    })
  })

  describe('isValidSession', () => {
    it('should return true for valid non-expired session', async () => {
      const { id: userId } = await insertUser(testPool)

      const session = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      const result = await repository.isValidSession(session.id)
      expect(result).toBe(true)
    })

    it('should return false for expired session', async () => {
      const { id: userId } = await insertUser(testPool)

      const session = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() - 60 * 1000),
      })

      const result = await repository.isValidSession(session.id)
      expect(result).toBe(false)
    })

    it('should return false for non-existent session', async () => {
      const result = await repository.isValidSession('non-existent-id')
      expect(result).toBe(false)
    })
  })

  describe('deleteExpiredSessions', () => {
    it('should delete only expired sessions', async () => {
      const { id: userId } = await insertUser(testPool)

      const expiredSession = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() - 60 * 1000),
      })

      const validSession = await repository.create({
        id: crypto.randomUUID(),
        userId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      const deletedCount = await repository.deleteExpiredSessions()
      expect(deletedCount).toBe(1)

      const foundValidSession = await repository.findById(validSession.id)
      expect(foundValidSession).not.toBeNull()

      const foundExpiredSession = await repository.findById(expiredSession.id)
      expect(foundExpiredSession).toBeNull()
    })

    it('should return 0 when no expired sessions exist', async () => {
      const deletedCount = await repository.deleteExpiredSessions()
      expect(deletedCount).toBe(0)
    })

    it('indexes expires_at, which the sweep scans on', async () => {
      // The scheduled sweep runs `DELETE ... WHERE expires_at < now` against
      // the whole table. There is no behavioural assertion for an index, so
      // assert the schema directly.
      const [result] = await testPool.query(
        'SHOW INDEX FROM sessions WHERE Key_name = ?',
        ['sessions_expires_at_idx']
      )
      const rows = result as { Column_name: string }[]

      expect(rows.map(r => r.Column_name)).toEqual(['expires_at'])
    })
  })
})
