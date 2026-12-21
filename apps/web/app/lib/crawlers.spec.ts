// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NEVER_CRAWLED, robotsTxt, sitemapXml } from './crawlers';

const OPEN = { origin: 'https://shop.example', indexing: true };
const DEMO = { origin: 'http://127.0.0.1:5173', indexing: false };

describe('robotsTxt', () => {
  it('turns every crawler away from everything while indexing is off', () => {
    const lines = robotsTxt(DEMO).split('\n');
    expect(lines).toContain('User-agent: *');
    expect(lines).toContain('Disallow: /');
    expect(robotsTxt(DEMO)).not.toContain('Sitemap:');
  });

  it('opens the store and names the sitemap when indexing is on', () => {
    const text = robotsTxt(OPEN);
    const lines = text.split('\n');
    expect(lines).toContain('User-agent: *');
    expect(lines).not.toContain('Disallow: /');
    expect(lines).toContain('Sitemap: https://shop.example/sitemap.xml');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('keeps private, mid-purchase and internal pages closed even then', () => {
    const lines = robotsTxt(OPEN).split('\n');
    for (const path of [
      '/account',
      '/admin',
      '/api/',
      '/cart',
      '/checkout',
      '/search',
      '/status',
    ]) {
      expect(lines).toContain(`Disallow: ${path}`);
    }
    expect(NEVER_CRAWLED).toContain('/design-system');
  });
});

describe('sitemapXml', () => {
  it('lists each page with its full address', () => {
    const xml = sitemapXml(OPEN, ['/', '/categories', '/c/fasteners-fixings']);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<url><loc>https://shop.example/</loc></url>');
    expect(xml).toContain('<url><loc>https://shop.example/categories</loc></url>');
    expect(xml).toContain('<url><loc>https://shop.example/c/fasteners-fixings</loc></url>');
    expect(xml.match(/<url>/g)).toHaveLength(3);
  });

  it('escapes the characters that would break the XML', () => {
    const xml = sitemapXml(OPEN, [`/search?q=a&b=<c>"d'`]);
    expect(xml).toContain(
      '<loc>https://shop.example/search?q=a&amp;b=&lt;c&gt;&quot;d&apos;</loc>',
    );
  });

  it('is a valid, empty list when there are no pages', () => {
    const xml = sitemapXml(OPEN, []);
    expect(xml).toContain('<urlset');
    expect(xml).toContain('</urlset>');
    expect(xml).not.toContain('<url>');
  });
});
