import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MANIFEST_BACKGROUND, manifest } from '../../pwa-manifest'
import { presetBg } from '../theme/presets'

// vitest runs from the repo root
const fromRoot = (...parts: string[]): string => resolve(process.cwd(), ...parts)

function pngSize(file: string): { width: number; height: number } {
  const data = readFileSync(fromRoot('public', file))
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
}

describe('PWA manifest (configured values)', () => {
  it('has the app identity and standalone portrait display', () => {
    expect(manifest.name).toBe('Sổ Nhà')
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.lang).toBe('vi')
    expect(manifest.display).toBe('standalone')
    expect(manifest.orientation).toBe('portrait')
    expect(manifest.start_url).toBe('/')
  })

  it('uses the default preset light page colour for splash and frame (DESIGN decision 7)', () => {
    expect(manifest.theme_color).toBe(presetBg('ocean', 'light'))
    expect(manifest.background_color).toBe(MANIFEST_BACKGROUND)
  })

  it('declares 192, 512 and maskable 512 icons that exist with the right pixel size', () => {
    const icons = manifest.icons ?? []
    const by = (sizes: string, purpose?: string) =>
      icons.find((i) => i.sizes === sizes && i.purpose === purpose)
    const wanted = [by('192x192'), by('512x512'), by('512x512', 'maskable')]
    for (const icon of wanted) {
      expect(icon).toBeDefined()
      if (!icon) continue
      const [w] = (icon.sizes ?? '').split('x').map(Number)
      expect(pngSize(icon.src)).toEqual({ width: w, height: w })
    }
  })

  it('ships the favicon, apple-touch icon and svg source referenced by index.html', () => {
    const html = readFileSync(fromRoot('index.html'), 'utf8')
    for (const file of [
      'favicon.ico',
      'apple-touch-icon-180x180.png',
      'icon.svg',
      'theme-init.js',
    ]) {
      expect(existsSync(fromRoot('public', file))).toBe(true)
      expect(html).toContain(`/${file}`)
    }
    expect(pngSize('apple-touch-icon-180x180.png')).toEqual({ width: 180, height: 180 })
    expect(html).toContain('viewport-fit=cover')
    expect(html).not.toContain('user-scalable')
  })

  it('links an iOS launch image per iPhone size, each matching its media query', () => {
    const html = readFileSync(fromRoot('index.html'), 'utf8')
    const links = [
      ...html.matchAll(
        /device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)[^"]*"\s+href="\/([^"]+)"/g,
      ),
    ]
    expect(links.length).toBeGreaterThanOrEqual(12)
    for (const [, width, height, ratio, file] of links) {
      expect(pngSize(file as string)).toEqual({
        width: Number(width) * Number(ratio),
        height: Number(height) * Number(ratio),
      })
    }
  })
})
