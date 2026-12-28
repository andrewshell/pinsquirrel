import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2'
import mysql, { type Pool, type PoolConnection } from 'mysql2/promise'
import { onTestFinished } from 'vitest'
import { hasDriverErrorCode } from './repositories/driver-error.js'

/**
 * Row builders for the integration tests.
 *
 * The tests used to hand-write an `INSERT INTO users`/`INSERT INTO pins` per
 * case, and those column lists drifted — several omitted `email_encrypted` or
 * `status` entirely. Inserting through these helpers keeps every fixture row
 * on the full column list, so a new column is added in one place.
 */

export type InsertUserOptions = {
  id?: string
  username?: string
  passwordHash?: string | null
  emailHash?: string | null
  emailEncrypted?: string | null
  status?: 'unverified' | 'waitlist' | 'active'
  createdAt?: string | Date
  updatedAt?: string | Date
}

export type InsertedUser = {
  id: string
  username: string
}

export async function insertUser(
  pool: Pool,
  options: InsertUserOptions = {}
): Promise<InsertedUser> {
  const id = options.id ?? crypto.randomUUID()
  const username =
    options.username ?? `testuser-${crypto.randomUUID().slice(0, 8)}`

  await pool.query(
    `INSERT INTO users
       (id, username, password_hash, email_hash, email_encrypted, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      username,
      options.passwordHash ?? 'hashed_password',
      options.emailHash ?? 'hashed_email',
      options.emailEncrypted ?? null,
      options.status ?? 'unverified',
      options.createdAt ?? new Date(),
      options.updatedAt ?? options.createdAt ?? new Date(),
    ]
  )

  return { id, username }
}

export type InsertPinOptions = {
  userId: string
  url: string
  id?: string
  title?: string
  description?: string | null
  readLater?: boolean
  isPrivate?: boolean
  createdAt?: string
  updatedAt?: string
}

export async function insertPin(
  pool: Pool,
  options: InsertPinOptions
): Promise<string> {
  const id = options.id ?? crypto.randomUUID()

  await pool.query(
    `INSERT INTO pins
       (id, user_id, url, url_hash, title, description, read_later, is_private, created_at, updated_at)
     VALUES (?, ?, ?, MD5(?), ?, ?, ?, ?, ?, ?)`,
    [
      id,
      options.userId,
      options.url,
      options.url,
      options.title ?? 'Test Pin',
      options.description ?? null,
      options.readLater ?? false,
      options.isPrivate ?? false,
      options.createdAt ?? new Date(),
      options.updatedAt ?? options.createdAt ?? new Date(),
    ]
  )

  return id
}

/**
 * An open transaction that InnoDB will not pick as the victim of a deadlock
 * with a repository call: it has written more changes than the call will,
 * deleting a user with all they own included. It changes each row three
 * times: with three times the rows, the tests that open two of these timed
 * out. It is rolled back and released when the test ends. It
 * changes a column with no index: changing `username` left locks in that
 * unique index, and a second one waited on them to insert its rows.
 */
export async function heavyTransaction(pool: Pool): Promise<PoolConnection> {
  const bystanders = await Promise.all(
    Array.from({ length: 20 }, () =>
      insertUser(pool, { emailHash: crypto.randomUUID() })
    )
  )
  const connection = await pool.getConnection()
  await connection.beginTransaction()
  for (const suffix of ['.', '', '.']) {
    for (const bystander of bystanders) {
      await connection.query(
        "UPDATE users SET password_hash = CONCAT('hashed_password', ?) WHERE id = ?",
        [suffix, bystander.id]
      )
    }
  }
  onTestFinished(async () => {
    await connection.rollback()
    connection.release()
  })
  return connection
}

/** Lock waits give up after a second where the server default is fifty. */
export async function impatientDatabase(url: string): Promise<MySql2Database> {
  const pool = mysql.createPool({ uri: url, connectionLimit: 1 })
  await pool.query('SET SESSION innodb_lock_wait_timeout = 1')
  onTestFinished(() => pool.end())
  return drizzle({ client: pool })
}

/** The test may roll it back sooner. */
export async function transactionHolding(
  pool: Pool,
  lockingRead: string,
  params: unknown[]
): Promise<PoolConnection> {
  const connection = await pool.getConnection()
  await connection.beginTransaction()
  await connection.query(lockingRead, params)
  onTestFinished(async () => {
    await connection.rollback()
    connection.release()
  })
  return connection
}

/**
 * Wait until another transaction holds the row that `lockingRead` asks for.
 *
 * A test that stages a deadlock has to know the call it is testing has taken
 * its lock. A fixed pause only guesses: when the call started late, the
 * deadlock never formed and the test failed.
 */
export async function untilHeld(
  pool: Pool,
  lockingRead: string,
  params: unknown[]
): Promise<void> {
  const deadline = Date.now() + 3000
  while (Date.now() < deadline) {
    try {
      await pool.query(`${lockingRead} NOWAIT`, params)
    } catch (error) {
      if (hasDriverErrorCode(error, 'ER_LOCK_NOWAIT')) return
      throw error
    }
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error(`Nothing took the lock: ${lockingRead}`)
}

/**
 * What `operation` settled to, or a marker if it is still blocked, so that a
 * test can fail on its assertion instead of waiting out a lock.
 */
export async function outcomeOf(operation: Promise<unknown>): Promise<unknown> {
  let timer: NodeJS.Timeout | undefined
  const blocked = new Promise(resolve => {
    timer = setTimeout(() => resolve('still blocked'), 3000)
  })
  try {
    return await Promise.race([operation, blocked])
  } finally {
    clearTimeout(timer)
  }
}
