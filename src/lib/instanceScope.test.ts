import { instanceScope } from './instanceScope';

describe('instanceScope', () => {
  it('keeps only the characters a secure-store key accepts', () => {
    expect(instanceScope('https://portainer.lan:9443')).toBe('https_3a_2f_2fportainer.lan_3a9443');
    expect(instanceScope('http://192.168.1.10/portainer')).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it('never gives two addresses the same scope', () => {
    // A substitution by `_` alone would merge these two.
    expect(instanceScope('https://a_b.lan')).not.toBe(instanceScope('https://a/b.lan'));
    // Without a fixed width, "é" then "a" would read like a single wider code.
    expect(instanceScope('https://ບ.lan')).not.toBe(instanceScope('https://éa.lan'));
  });
});
