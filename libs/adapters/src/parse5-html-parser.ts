import { parse } from 'parse5'
import type { HtmlParser, MetadataResult } from '@pinsquirrel/domain'
import { elementsIn, textOf } from './html-elements.js'

export class Parse5HtmlParser implements HtmlParser {
  parseMetadata(html: string): MetadataResult {
    let title: string | undefined
    let description: string | undefined

    for (const element of elementsIn(parse(html))) {
      if (title === undefined && element.tagName === 'title') {
        title = textOf(element).trim()
      } else if (description === undefined && element.tagName === 'meta') {
        const attrs = new Map(element.attrs.map(a => [a.name, a.value]))
        if (attrs.get('name') === 'description') {
          description = attrs.get('content')?.trim() ?? ''
        }
      }
      if (title !== undefined && description !== undefined) break
    }

    const metadata: MetadataResult = {}

    if (title) {
      metadata.title = title
    }

    if (description) {
      metadata.description = description
    }

    return metadata
  }
}
