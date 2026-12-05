import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * A minimal in-memory stand-in for Cloudflare's D1 binding built on Node's
 * SQLite. It implements the subset the repository uses (prepare, bind, run,
 * first, batch) with D1's return shapes and default foreign-key enforcement,
 * and applies the real migrations so tests exercise the production schema.
 */

function plain(row) {
  return row ? { ...row } : row
}

/**
 * The repository writes numbered parameters (?1, ?2). Some Node releases
 * reject those when values are passed by position ("column index out of
 * range"), so numbered statements get their values by number instead.
 */
function bindings(sql, params) {
  if (!/\?\d/.test(sql)) return params
  return [Object.fromEntries(params.map((param, index) => [index + 1, param]))]
}

class Statement {
  constructor(db, sql, params = []) {
    this.db = db
    this.sql = sql
    this.params = params
  }

  bind(...params) {
    for (const param of params) {
      if (param === undefined) throw new Error('D1_TYPE_ERROR: undefined cannot be bound')
    }
    return new Statement(this.db, this.sql, params)
  }

  execute() {
    const statement = this.db.prepare(this.sql)
    if (statement.columns().length > 0) {
      return { success: true, results: statement.all(...bindings(this.sql, this.params)).map(plain), meta: { changes: 0, last_row_id: 0 } }
    }
    const info = statement.run(...bindings(this.sql, this.params))
    return {
      success: true,
      results: [],
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    }
  }

  async run() {
    return this.execute()
  }

  async first(column) {
    const row = plain(this.db.prepare(this.sql).get(...bindings(this.sql, this.params)))
    if (!row) return null
    return column ? row[column] : row
  }
}

/**
 * Creates a fresh migrated database exposing the D1 API subset.
 *
 * @returns {object} The D1-compatible binding.
 */
export function createTestD1() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')

  const migrationsDir = join(import.meta.dirname, '..', '..', 'migrations')
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(migrationsDir, file), 'utf8'))
  }

  return {
    raw: db,
    prepare(sql) {
      return new Statement(db, sql)
    },
    async batch(statements) {
      db.exec('BEGIN')
      try {
        const results = statements.map((statement) => statement.execute())
        db.exec('COMMIT')
        return results
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}
