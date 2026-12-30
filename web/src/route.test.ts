import { describe, expect, it } from 'vitest';
import { joinLink, route } from './route.ts';

describe('which screen an address opens', () => {
  it.each([
    ['', { screen: 'home' }],
    ['#', { screen: 'home' }],
    ['#host', { screen: 'host' }],
    ['#HOST', { screen: 'host' }],
    ['#new', { screen: 'new' }],
    ['#play', { screen: 'play' }],
    ['#join', { screen: 'join', room: '' }],
    ['#KTMW', { screen: 'join', room: 'KTMW' }],
    ['#ktmw', { screen: 'join', room: 'KTMW' }],
    ['#%20KTMW%20', { screen: 'join', room: 'KTMW' }],
    ['#host=KTMW', { screen: 'join', room: 'HOST' }], // no way to ask for someone's room as host
    ['#%', { screen: 'home' }],
  ])('%s', (hash, expected) => expect(route(hash)).toEqual(expected));

  it('fills in the code from a copied link', () => {
    const link = joinLink('https://example.com', 'KTMW');
    expect(route(new URL(link).hash)).toEqual({ screen: 'join', room: 'KTMW' });
  });
});
