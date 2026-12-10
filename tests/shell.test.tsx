import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { App } from '../src/ui/App'

it('renders the Arabic foundation screen', () => {
  expect(renderToStaticMarkup(<App />)).toContain('قياس تانكات الزيت الخام')
})
