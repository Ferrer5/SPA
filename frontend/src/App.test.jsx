import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('P1 application shell', () => {
  it('renders the public schedule heading and login action', () => {
    const markup = renderToStaticMarkup(<App />)
    expect(markup).toContain('Published Schedules')
    expect(markup).toContain('Log in')
  })

  it('renders the public and login shell without management data', () => {
    const markup = renderToStaticMarkup(<App />)
    expect(markup).not.toContain('School Years')
  })
})
