import { describe, it, expect, beforeEach } from 'vitest'
import { Parse5HtmlParser } from './parse5-html-parser.js'

describe('Parse5HtmlParser', () => {
  let parser: Parse5HtmlParser

  beforeEach(() => {
    parser = new Parse5HtmlParser()
  })

  it('should extract title and description', () => {
    const html = `
      <html>
        <head>
          <title>   Test Page Title   </title>
          <meta name="description" content="   Test description   ">
        </head>
      </html>
    `

    const result = parser.parseMetadata(html)

    expect(result).toEqual({
      title: 'Test Page Title',
      description: 'Test description',
    })
  })

  it('should handle missing title', () => {
    const html = `
      <html>
        <head>
          <meta name="description" content="Test description">
        </head>
      </html>
    `

    const result = parser.parseMetadata(html)

    expect(result).toEqual({
      description: 'Test description',
    })
  })

  it('should handle missing description', () => {
    const html = `
      <html>
        <head>
          <title>Test Title</title>
        </head>
      </html>
    `

    const result = parser.parseMetadata(html)

    expect(result).toEqual({
      title: 'Test Title',
    })
  })

  it('should return empty object when no metadata found', () => {
    const html = '<html><head></head></html>'

    const result = parser.parseMetadata(html)

    expect(result).toEqual({})
  })

  it('should trim whitespace from title and description', () => {
    const html = `
      <html>
        <head>
          <title>   Title with spaces   </title>
          <meta name="description" content="   Description with spaces   ">
        </head>
      </html>
    `

    const result = parser.parseMetadata(html)

    expect(result).toEqual({
      title: 'Title with spaces',
      description: 'Description with spaces',
    })
  })

  // The page comes from whatever URL a user typed, so its shape is hostile
  // until proven otherwise. Both of these once took the event loop or the
  // parse down with them.
  it('reads the title of a deeply nested page without stalling', () => {
    const html = '<title>Deep</title>' + '<b>'.repeat(150_000)

    const start = performance.now()
    const result = parser.parseMetadata(html)

    expect(result).toEqual({ title: 'Deep' })
    // Linear work takes a fraction of a second; quadratic took over ten.
    expect(performance.now() - start).toBeLessThan(3000)
  }, 60_000)

  it('survives consecutive low surrogates', () => {
    const html = '<title>Odd \uDC00\uDC00 text</title>'

    expect(parser.parseMetadata(html).title).toMatch(/^Odd .* text$/)
  })

  it('takes the first title and the first matching description', () => {
    const html = `
      <title>First</title>
      <meta name="keywords" content="not this">
      <meta name="description" content="One">
      <meta name="description" content="Two">
      <title>Second</title>
    `

    expect(parser.parseMetadata(html)).toEqual({
      title: 'First',
      description: 'One',
    })
  })
})
